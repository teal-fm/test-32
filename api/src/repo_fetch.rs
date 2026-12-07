//! Downloading repos politely, with a mirror to fall back on.
//!
//! A repo is fetched from its own PDS first (`com.atproto.sync.getRepo`).
//! Rate limits (429) and transient failures (5xx, timeouts, connection
//! errors) are retried with backoff; if the PDS still can't serve it, or the
//! DID can't be resolved at all, the repo comes from Hubble
//! (<https://hubble.microcosm.blue>), a public mirror of atproto repos.
//!
//! Accounts the PDS reports as deactivated, taken down or suspended are not
//! fetched from the mirror: their owner (or a moderator) chose to hide them.
//!
//! Downloads to any one host are capped (`IMPORT_PER_HOST`, default 3), so a
//! bulk import never hammers a small self-hosted PDS. `IMPORT_SOURCE=hubble`
//! reads every repo from Hubble instead.

use anyhow::{anyhow, bail, Context, Result};
use bytes::Bytes;
use reqwest::{header, Client, StatusCode};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tokio::sync::Semaphore;

pub const HUBBLE: &str = "https://hubble.microcosm.blue";

/// Hubble asks clients to identify themselves with a contact.
const USER_AGENT: &str = "teal-yearinmusic/1.0 (+https://yearinmusic.teal.fm; atproto: @teal.fm)";

/// Retries per source before giving up on it.
const ATTEMPTS: u32 = 4;
/// A PDS asking us to wait longer than this gets skipped for the mirror.
const MAX_RETRY_AFTER: Duration = Duration::from_secs(30);

/// Where a repo came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RepoSource {
    Pds,
    Hubble,
}

impl std::fmt::Display for RepoSource {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(match self {
            RepoSource::Pds => "pds",
            RepoSource::Hubble => "hubble",
        })
    }
}

/// The account exists but isn't public right now (deactivated, taken down,
/// suspended, deleted). Not an error worth retrying elsewhere.
#[derive(Debug)]
pub struct AccountUnavailable(pub String);

impl std::fmt::Display for AccountUnavailable {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "account unavailable: {}", self.0)
    }
}

impl std::error::Error for AccountUnavailable {}

pub fn client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(10))
            // big repos are 100MB+; this bounds a stalled transfer, not a slow one
            .timeout(Duration::from_secs(600))
            .build()
            .expect("failed to build HTTP client")
    })
}

fn per_host_limit() -> usize {
    std::env::var("IMPORT_PER_HOST")
        .ok()
        .and_then(|v| v.parse().ok())
        .filter(|n| *n > 0)
        .unwrap_or(3)
}

/// One semaphore per host, created on first use.
fn host_slot(url: &str) -> Arc<Semaphore> {
    static SLOTS: OnceLock<Mutex<HashMap<String, Arc<Semaphore>>>> = OnceLock::new();
    let host = reqwest::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(str::to_string))
        .unwrap_or_default();
    let mut slots = SLOTS.get_or_init(Default::default).lock().unwrap();
    slots
        .entry(host)
        .or_insert_with(|| Arc::new(Semaphore::new(per_host_limit())))
        .clone()
}

/// Downloads `did`'s repo CAR from its PDS, falling back to Hubble.
/// `IMPORT_SOURCE=hubble` skips PDSes and reads everything from Hubble.
pub async fn download_repo(did: &str) -> Result<(Bytes, RepoSource)> {
    let hubble_only = std::env::var("IMPORT_SOURCE").is_ok_and(|v| v.eq_ignore_ascii_case("hubble"));
    let pds_error = match crate::atproto::resolve_did_document(did).await {
        _ if hubble_only => anyhow!("IMPORT_SOURCE=hubble"),
        Ok(doc) => {
            let url = format!(
                "{}/xrpc/com.atproto.sync.getRepo?did={}",
                doc.pds.trim_end_matches('/'),
                did
            );
            match get_car(&url).await {
                Ok(bytes) => return Ok((bytes, RepoSource::Pds)),
                Err(e) if e.is::<AccountUnavailable>() => return Err(e),
                Err(e) => e.context(format!("PDS {}", doc.pds)),
            }
        }
        Err(e) => e.context("resolving DID"),
    };

    tracing::debug!("{did}: {pds_error:#}; trying Hubble");
    match download_from_hubble(did).await {
        Ok(bytes) => {
            tracing::info!("{did}: fetched from Hubble ({pds_error:#})");
            Ok((bytes, RepoSource::Hubble))
        }
        Err(hubble_error) => Err(anyhow!("{pds_error:#}; Hubble: {hubble_error:#}")),
    }
}

/// Downloads `did`'s repo CAR from Hubble only.
pub async fn download_from_hubble(did: &str) -> Result<Bytes> {
    get_car(&format!("{HUBBLE}/xrpc/com.atproto.sync.getRepo?did={did}")).await
}

/// GETs a CAR, retrying rate limits and transient failures.
async fn get_car(url: &str) -> Result<Bytes> {
    let slot = host_slot(url);
    let mut last_error = anyhow!("no attempts made");

    for attempt in 0..ATTEMPTS {
        let wait = {
            let _permit = slot.acquire().await?;
            match client()
                .get(url)
                .header(header::ACCEPT, "application/vnd.ipld.car")
                .send()
                .await
            {
                Ok(response) if response.status().is_success() => match response.bytes().await {
                    Ok(bytes) => return Ok(bytes),
                    // a connection dropped mid-download is worth another try
                    Err(e) => {
                        last_error = anyhow!(e).context("reading repo body");
                        backoff(attempt)
                    }
                },
                Ok(response) => {
                    let status = response.status();
                    let retry_after = retry_after(&response);
                    let body = response.text().await.unwrap_or_default();
                    let xrpc_error = serde_json::from_str::<serde_json::Value>(&body)
                        .ok()
                        .and_then(|v| v.get("error")?.as_str().map(str::to_string));

                    if let Some(err) = xrpc_error.as_deref() {
                        if matches!(err, "RepoDeactivated" | "RepoTakendown" | "RepoSuspended" | "RepoGone") {
                            bail!(AccountUnavailable(err.to_string()));
                        }
                    }
                    last_error = anyhow!(
                        "{status}{}",
                        xrpc_error.map(|e| format!(" {e}")).unwrap_or_default()
                    );

                    if status == StatusCode::TOO_MANY_REQUESTS {
                        match retry_after {
                            Some(d) if d > MAX_RETRY_AFTER => return Err(last_error.context("rate limited")),
                            Some(d) => d,
                            None => backoff(attempt),
                        }
                    } else if status.is_server_error() {
                        backoff(attempt)
                    } else {
                        // 4xx: retrying the same host won't help
                        return Err(last_error);
                    }
                }
                Err(e) if e.is_timeout() || e.is_connect() || e.is_request() => {
                    last_error = anyhow!(e);
                    backoff(attempt)
                }
                Err(e) => return Err(e.into()),
            }
        };
        if attempt + 1 < ATTEMPTS {
            tokio::time::sleep(wait).await;
        }
    }
    Err(last_error.context(format!("gave up after {ATTEMPTS} attempts")))
}

/// `Retry-After` seconds, or the `ratelimit-reset` epoch the PDS reports.
fn retry_after(response: &reqwest::Response) -> Option<Duration> {
    let headers = response.headers();
    if let Some(secs) = headers
        .get(header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().parse::<u64>().ok())
    {
        return Some(Duration::from_secs(secs.max(1)));
    }
    let reset = headers
        .get("ratelimit-reset")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().parse::<u64>().ok())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs();
    Some(Duration::from_secs(reset.saturating_sub(now).max(1)))
}

fn backoff(attempt: u32) -> Duration {
    Duration::from_millis(750 * 2u64.pow(attempt.min(5)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hosts_share_a_slot() {
        let a = host_slot("https://pds.example.com/xrpc/com.atproto.sync.getRepo?did=x");
        let b = host_slot("https://pds.example.com/xrpc/com.atproto.sync.getRepo?did=y");
        let c = host_slot("https://other.example.com/xrpc/x");
        assert!(Arc::ptr_eq(&a, &b));
        assert!(!Arc::ptr_eq(&a, &c));
    }

    /// Hits Hubble: `cargo test --lib -- --ignored hubble`.
    #[tokio::test]
    #[ignore]
    async fn hubble_serves_a_repo() {
        let url = format!("{HUBBLE}/xrpc/com.atproto.sync.getRepo?did=did:plc:l7fpiorwsbjno6pre4rcmp3p");
        let car = get_car(&url).await.unwrap();
        assert!(car.len() > 1000);
        let missing = format!("{HUBBLE}/xrpc/com.atproto.sync.getRepo?did=did:plc:aaaaaaaaaaaaaaaaaaaaaaaa");
        assert!(get_car(&missing).await.is_err());
    }
}
