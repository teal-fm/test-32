//! Reads plays from teal's HappyView instance (`fm.teal.feed.getActorFeed`).
//!
//! HappyView indexes both `fm.teal.feed.play` and `fm.teal.alpha.feed.play`
//! into one table keyed by (did, rkey), keeping the `fm.teal.feed.play` copy
//! when a play exists in both, so migrated plays come back once. That beats
//! downloading and walking a whole repo CAR per user.
//!
//! Configuration (all optional):
//! - `HAPPYVIEW_URL`: instance base URL; defaults to `https://view.teal.fm`.
//!   Set it to an empty string to turn HappyView off and always read repos.
//! - `HAPPYVIEW_CLIENT_KEY` / `HAPPYVIEW_CLIENT_SECRET`: a confidential API
//!   client, so requests are rate limited as this app, not as anonymous.

use anyhow::{Context, Result, bail};
use reqwest::StatusCode;
use serde::Deserialize;
use std::sync::OnceLock;
use std::time::Duration;

use crate::atproto::{ScrobbleRecord, normalize_mbid};

const DEFAULT_URL: &str = "https://view.teal.fm";
const METHOD: &str = "fm.teal.feed.getActorFeed";
/// The lexicon's maximum page size.
const PAGE_SIZE: u32 = 50;
/// How many times one page is retried after a 429 or a transient failure.
const MAX_RETRIES: u32 = 8;

struct Config {
    base: String,
    client_key: Option<String>,
    client_secret: Option<String>,
}

fn config() -> &'static Option<Config> {
    static CONFIG: OnceLock<Option<Config>> = OnceLock::new();
    CONFIG.get_or_init(|| {
        let base = std::env::var("HAPPYVIEW_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());
        let base = base.trim().trim_end_matches('/').to_string();
        if base.is_empty() {
            return None;
        }
        let non_empty = |name: &str| std::env::var(name).ok().filter(|v| !v.trim().is_empty());
        Some(Config {
            base,
            client_key: non_empty("HAPPYVIEW_CLIENT_KEY"),
            client_secret: non_empty("HAPPYVIEW_CLIENT_SECRET"),
        })
    })
}

/// Whether HappyView is configured; when it isn't, callers read repos directly.
pub fn enabled() -> bool {
    config().is_some()
}

fn http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("teal-wrapped-api")
            .build()
            .expect("failed to build HappyView HTTP client")
    })
}

#[derive(Debug, Deserialize)]
struct PlaysPage {
    #[serde(default)]
    plays: Vec<Play>,
    cursor: Option<String>,
}

/// `fm.teal.feed.defs#playView`, plus the play's `uri`, which teal's
/// HappyView script adds so plays can be told apart.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Play {
    uri: String,
    track_name: String,
    #[serde(default)]
    artists: Vec<Artist>,
    track_mb_id: Option<String>,
    release_name: Option<String>,
    release_mb_id: Option<String>,
    recording_mb_id: Option<String>,
    duration: Option<i64>,
    /// Normalized by HappyView to `YYYY-MM-DDTHH:MM:SSZ`.
    played_time: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Artist {
    artist_name: String,
    artist_mb_id: Option<String>,
}

impl From<Play> for ScrobbleRecord {
    fn from(p: Play) -> Self {
        let artist_mb_ids: Vec<String> = p
            .artists
            .iter()
            .filter_map(|a| a.artist_mb_id.as_deref().and_then(normalize_mbid))
            .collect();
        ScrobbleRecord {
            uri: p.uri,
            cid: String::new(),
            track_name: p.track_name,
            artists: p.artists.into_iter().map(|a| a.artist_name).collect(),
            played_time: p.played_time,
            duration: p.duration,
            recording_mb_id: p.recording_mb_id.as_deref().and_then(normalize_mbid),
            track_mb_id: p.track_mb_id.as_deref().and_then(normalize_mbid),
            release_mb_id: p.release_mb_id.as_deref().and_then(normalize_mbid),
            release_name: p.release_name,
            artist_mb_ids: (!artist_mb_ids.is_empty()).then_some(artist_mb_ids),
        }
    }
}

/// Every play `did` has in HappyView, or only those played in `year` (UTC).
///
/// Pages run newest first, so a year's fetch skips past newer plays and stops
/// at the first play before the year begins.
pub async fn fetch_plays(did: &str, year: Option<u32>) -> Result<Vec<ScrobbleRecord>> {
    let Some(cfg) = config() else {
        bail!("HappyView is disabled (HAPPYVIEW_URL is empty)");
    };

    // played_at is fixed-width ISO 8601 in UTC, so these compare as strings.
    let bounds = year.map(|y| (format!("{y:04}-01-01T00:00:00Z"), format!("{:04}-01-01T00:00:00Z", y + 1)));

    let mut plays = Vec::new();
    let mut cursor: Option<String> = None;
    let mut pages = 0u32;

    loop {
        let page = fetch_page(cfg, did, cursor.as_deref()).await?;
        pages += 1;
        let mut reached_start = false;

        for play in page.plays {
            if let (Some((start, end)), Some(played)) = (&bounds, play.played_time.as_deref()) {
                if played >= end.as_str() {
                    continue;
                }
                if played < start.as_str() {
                    reached_start = true;
                    break;
                }
            }
            plays.push(ScrobbleRecord::from(play));
        }

        match page.cursor {
            Some(next) if !reached_start => cursor = Some(next),
            _ => break,
        }
    }

    tracing::info!(
        "happyview: {} plays for {}{} in {} page(s)",
        plays.len(),
        did,
        year.map(|y| format!(" in {y}")).unwrap_or_default(),
        pages
    );
    Ok(plays)
}

async fn fetch_page(cfg: &Config, did: &str, cursor: Option<&str>) -> Result<PlaysPage> {
    let url = format!("{}/xrpc/{METHOD}", cfg.base);
    let limit = PAGE_SIZE.to_string();
    let mut attempt = 0;

    loop {
        let mut query = vec![("authorDID", did), ("limit", limit.as_str())];
        if let Some(cursor) = cursor {
            query.push(("cursor", cursor));
        }
        let mut request = http().get(&url).query(&query);
        if let Some(key) = &cfg.client_key {
            request = request.header("X-Client-Key", key);
        }
        if let Some(secret) = &cfg.client_secret {
            request = request.header("X-Client-Secret", secret);
        }

        let wait = match request.send().await {
            Ok(response) if response.status().is_success() => {
                return response
                    .json::<PlaysPage>()
                    .await
                    .context("HappyView returned an unexpected getActorFeed response");
            }
            Ok(response) if response.status() == StatusCode::TOO_MANY_REQUESTS => {
                retry_after(&response).unwrap_or(Duration::from_secs(2))
            }
            Ok(response) if response.status().is_server_error() => backoff(attempt),
            Ok(response) => {
                let status = response.status();
                let body = response.text().await.unwrap_or_default();
                bail!("HappyView {METHOD} failed: {status} {body}");
            }
            Err(e) if e.is_timeout() || e.is_connect() => backoff(attempt),
            Err(e) => return Err(e).context("HappyView request failed"),
        };

        attempt += 1;
        if attempt > MAX_RETRIES {
            bail!("HappyView {METHOD} still failing after {MAX_RETRIES} retries");
        }
        tracing::debug!("happyview: retrying {} page in {:?}", did, wait);
        tokio::time::sleep(wait).await;
    }
}

fn retry_after(response: &reqwest::Response) -> Option<Duration> {
    let secs: u64 = response
        .headers()
        .get(reqwest::header::RETRY_AFTER)?
        .to_str()
        .ok()?
        .trim()
        .parse()
        .ok()?;
    Some(Duration::from_secs(secs.clamp(1, 60)))
}

fn backoff(attempt: u32) -> Duration {
    Duration::from_millis(500 * 2u64.pow(attempt.min(6)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_a_play_view() {
        let page: PlaysPage = serde_json::from_str(
            r#"{"cursor":"2026-12-02T23:34:15Z|3n3pwefrqqlrx","plays":[{
                "uri":"at://did:plc:x/fm.teal.feed.play/3n3pwfc7scizr",
                "trackName":"All The Time In The World",
                "artists":[{"artistName":"The Avalanches","artistMbId":"mbid:a6623d39-2d8e-4f70-8242-0a9553b91e50"},
                           {"artistName":"Vegyn"}],
                "releaseName":"No Bad Memories","releaseMbId":"mbid:5fc35016-b9d0-4474-a3fc-37eb734722cc",
                "recordingMbId":"mbid:6585cfd7-b0e9-4dd5-8a27-3a5ecea4dcd7",
                "duration":188,"playedTime":"2026-12-02T23:34:45Z","submissionClientAgent":"piper/v0.1.1"}]}"#,
        )
        .unwrap();
        assert_eq!(page.cursor.as_deref(), Some("2026-12-02T23:34:15Z|3n3pwefrqqlrx"));

        let s = ScrobbleRecord::from(page.plays.into_iter().next().unwrap());
        assert_eq!(s.artists, vec!["The Avalanches", "Vegyn"]);
        assert_eq!(
            s.artist_mb_ids,
            Some(vec!["a6623d39-2d8e-4f70-8242-0a9553b91e50".to_string()])
        );
        assert_eq!(s.release_mb_id.as_deref(), Some("5fc35016-b9d0-4474-a3fc-37eb734722cc"));
        assert_eq!(s.recording_mb_id.as_deref(), Some("6585cfd7-b0e9-4dd5-8a27-3a5ecea4dcd7"));
        assert_eq!(s.duration, Some(188));
        assert_eq!(s.played_time.as_deref(), Some("2026-12-02T23:34:45Z"));
    }

    #[test]
    fn tolerates_sparse_plays() {
        let page: PlaysPage = serde_json::from_str(
            r#"{"plays":[{"uri":"at://did:plc:x/fm.teal.alpha.feed.play/a","trackName":"Untitled","artists":[]}]}"#,
        )
        .unwrap();
        assert!(page.cursor.is_none());
        let s = ScrobbleRecord::from(page.plays.into_iter().next().unwrap());
        assert!(s.artist_mb_ids.is_none() && s.played_time.is_none());
    }
}
