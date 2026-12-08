//! Bulk-imports plays into the database.
//!
//!   import_scrobbles <did> [years]
//!   import_scrobbles --all [years] [parallelism] [--fresh] [--refresh-every=SECS]
//!
//! `years` is a year (`2026`) or an inclusive range (`2025-2026`); without
//! it every play is imported. `--all` finds every repo with teal plays
//! (relay, falling back to Lightrail) and imports them `parallelism` at a
//! time (default 10), at most `IMPORT_PER_HOST` (default 3) per PDS.
//!
//! Repos come from each user's PDS, falling back to the Hubble mirror when a
//! PDS rate-limits, errors or is offline (see `repo_fetch`). Plays already
//! stored are skipped, so re-running is safe.
//!
//! `--all` resumes: DIDs finished for the same years in the last 24 hours are
//! skipped (`--fresh` imports everyone again). The stats views are refreshed
//! every `--refresh-every` seconds (default 300) and at the end, rather than
//! after every user, and refreshed users' cached wrapped pages are dropped so
//! they rebuild with the new plays.
//!
//! A progress bar stays pinned under the log on a terminal; when output is
//! redirected to a file, a progress line is logged every 30 seconds instead.

use anyhow::{bail, Context};
use chrono::Datelike;
use futures::stream::{self, StreamExt};
use indicatif::{ProgressBar, ProgressDrawTarget, ProgressStyle};
use std::collections::HashSet;
use std::io::{IsTerminal, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use teal_wrapped_api::repo_fetch::{AccountUnavailable, RepoSource};
use teal_wrapped_api::{atproto, db};
use tracing_subscriber::fmt::MakeWriter;

const DEFAULT_PARALLELISM: usize = 10;
const RESUME_HOURS: i64 = 24;
const LOG_PROGRESS_EVERY: Duration = Duration::from_secs(30);

/// An inclusive range of years, e.g. `2026` or `2025-2026`.
#[derive(Clone, Copy)]
struct Years(u32, u32);

impl Years {
    fn contains(self, y: u32) -> bool {
        (self.0..=self.1).contains(&y)
    }
}

impl std::fmt::Display for Years {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        if self.0 == self.1 {
            write!(f, "{}", self.0)
        } else {
            write!(f, "{}-{}", self.0, self.1)
        }
    }
}

fn parse_years(arg: &str) -> anyhow::Result<Years> {
    let (a, b) = arg.split_once('-').unwrap_or((arg, arg));
    let a: u32 = a.trim().parse().context("Failed to parse year. Use e.g. 2026 or 2025-2026.")?;
    let b: u32 = b.trim().parse().context("Failed to parse year. Use e.g. 2026 or 2025-2026.")?;
    anyhow::ensure!(a <= b, "year range {a}-{b} is backwards");
    Ok(Years(a, b))
}

struct Args {
    did: Option<String>,
    years: Option<Years>,
    parallelism: usize,
    fresh: bool,
    refresh_every: Duration,
}

fn parse_args() -> anyhow::Result<Args> {
    let mut positional = Vec::new();
    let mut all = false;
    let mut fresh = false;
    let mut refresh_every = Duration::from_secs(300);
    for arg in std::env::args().skip(1) {
        match arg.as_str() {
            "--all" => all = true,
            "--fresh" => fresh = true,
            a if a.starts_with("--refresh-every=") => {
                let secs: u64 = a["--refresh-every=".len()..].parse().context("--refresh-every takes seconds")?;
                refresh_every = Duration::from_secs(secs.max(30));
            }
            a if a.starts_with("--") => bail!("unknown flag {a}"),
            _ => positional.push(arg),
        }
    }
    let mut positional = positional.into_iter();
    let did = if all { None } else { positional.next() };
    if !all && did.is_none() {
        bail!(
            "usage: import_scrobbles <did> [years]\n       import_scrobbles --all [years] [parallelism] [--fresh] [--refresh-every=SECS]"
        );
    }
    let years = positional.next().map(|a| parse_years(&a)).transpose()?;
    let parallelism = match positional.next() {
        Some(p) => p.parse().context("parallelism must be a number")?,
        None => DEFAULT_PARALLELISM,
    };
    Ok(Args { did, years, parallelism: parallelism.max(1), fresh, refresh_every })
}

/// Sends log lines through the progress bar so the bar stays at the bottom.
#[derive(Clone)]
struct BarWriter(ProgressBar);

struct BarLine(ProgressBar, Vec<u8>);

impl Write for BarLine {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.1.extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl Drop for BarLine {
    fn drop(&mut self) {
        let line = std::mem::take(&mut self.1);
        self.0.suspend(|| {
            let _ = std::io::stderr().write_all(&line);
        });
    }
}

impl<'a> MakeWriter<'a> for BarWriter {
    type Writer = BarLine;
    fn make_writer(&'a self) -> BarLine {
        BarLine(self.0.clone(), Vec::new())
    }
}

#[derive(Default)]
struct Counts {
    imported: AtomicU64,
    empty: AtomicU64,
    unavailable: AtomicU64,
    failed: AtomicU64,
    via_hubble: AtomicU64,
    plays: AtomicU64,
    new_plays: AtomicU64,
}

impl Counts {
    fn summary(&self) -> String {
        let n = |a: &AtomicU64| a.load(Ordering::Relaxed);
        format!(
            "{} imported · {} no plays · {} unavailable · {} failed · {} via hubble · {} plays (+{} new)",
            n(&self.imported),
            n(&self.empty),
            n(&self.unavailable),
            n(&self.failed),
            n(&self.via_hubble),
            group(n(&self.plays)),
            group(n(&self.new_plays)),
        )
    }
}

fn group(n: u64) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

enum Outcome {
    Imported { plays: usize, new: u64, source: RepoSource },
    Empty { source: RepoSource },
}

/// `stage` is told what the import moves on to, for single-user progress.
async fn import_did(
    pool: &sqlx::PgPool,
    did: &str,
    years: Option<Years>,
    stage: &dyn Fn(String),
) -> anyhow::Result<Outcome> {
    stage("downloading repo…".into());
    let (scrobbles, source) = atproto::fetch_scrobbles_with_source(did).await?;
    let scrobbles: Vec<_> = match years {
        Some(range) => scrobbles
            .into_iter()
            .filter(|s| {
                s.played_time
                    .as_deref()
                    .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
                    .is_some_and(|dt| range.contains(dt.year() as u32))
            })
            .collect(),
        None => scrobbles,
    };
    if scrobbles.is_empty() {
        return Ok(Outcome::Empty { source });
    }
    stage(format!("storing {} plays from {source}…", group(scrobbles.len() as u64)));
    let new = db::insert_user_plays(pool, did, &scrobbles)
        .await
        .context("storing plays")?;
    Ok(Outcome::Imported { plays: scrobbles.len(), new, source })
}

/// Single-user progress: the spinner shows the current step, and each step is
/// also logged with how long it took, so progress shows without a terminal.
struct Stages {
    bar: ProgressBar,
    current: Mutex<Option<(String, Instant)>>,
}

impl Stages {
    fn new(bar: ProgressBar) -> Self {
        Self { bar, current: Mutex::new(None) }
    }

    fn start(&self, msg: String) {
        self.done();
        tracing::info!("{msg}");
        self.bar.set_message(msg.clone());
        *self.current.lock().unwrap() = Some((msg, Instant::now()));
    }

    fn done(&self) {
        if let Some((msg, at)) = self.current.lock().unwrap().take() {
            tracing::info!("{} done in {:.1}s", msg.trim_end_matches('…'), at.elapsed().as_secs_f64());
        }
    }
}

/// Refreshes the stats views, then drops cached wrapped pages for users
/// whose plays changed since the last refresh.
async fn refresh(pool: &sqlx::PgPool, touched: &Mutex<HashSet<String>>) -> anyhow::Result<()> {
    let dids: Vec<String> = touched.lock().unwrap().drain().collect();
    let started = Instant::now();
    if let Err(e) = db::refresh_user_stats(pool).await {
        touched.lock().unwrap().extend(dids);
        return Err(e.context("refreshing stats views"));
    }
    let dropped = db::invalidate_wrapped(pool, &dids).await?;
    tracing::info!(
        "refreshed stats in {:.0}s; {} users updated, {} cached wrapped pages dropped",
        started.elapsed().as_secs_f64(),
        dids.len(),
        dropped
    );
    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    let args = parse_args()?;

    let bar = ProgressBar::with_draw_target(None, ProgressDrawTarget::stderr_with_hz(4));
    let interactive = std::io::stderr().is_terminal();
    tracing_subscriber::fmt()
        .with_env_filter(
            std::env::var("RUST_LOG").unwrap_or_else(|_| "import_scrobbles=info,teal_wrapped_api=warn".into()),
        )
        .with_ansi(interactive)
        .with_writer(BarWriter(bar.clone()))
        .init();

    let pool = db::init_db().await.context("Failed to initialize database")?;
    let years_key = args.years.map(|y| y.to_string()).unwrap_or_else(|| "all".into());

    if let Some(did) = &args.did {
        let started = Instant::now();
        bar.set_style(ProgressStyle::with_template("{spinner:.cyan} [{elapsed_precise}] {msg}").unwrap());
        bar.enable_steady_tick(Duration::from_millis(100));
        let stages = Stages::new(bar.clone());
        let stage = |msg: String| stages.start(msg);
        let outcome = import_did(&pool, did, args.years, &stage).await;
        let outcome = match outcome {
            Ok(o) => o,
            Err(e) => {
                bar.finish_and_clear();
                return Err(e);
            }
        };
        match outcome {
            Outcome::Imported { plays, new, source } => {
                stages.start(format!("refreshing stats (+{} new plays)…", group(new)));
                db::refresh_user_stats(&pool).await?;
                db::invalidate_wrapped(&pool, std::slice::from_ref(did)).await?;
                stages.done();
                bar.finish_and_clear();
                tracing::info!(
                    "{did}: {plays} plays in {years_key} (+{new} new) via {source} in {:.1}s",
                    started.elapsed().as_secs_f64()
                );
            }
            Outcome::Empty { source } => {
                bar.finish_and_clear();
                tracing::info!("{did}: no plays in {years_key} (via {source})")
            }
        }
        return Ok(());
    }

    tracing::info!("finding repos with teal plays…");
    let mut dids = atproto::fetch_all_dids().await.context("listing repos")?;
    let total_found = dids.len();
    if !args.fresh {
        let done: HashSet<String> = db::recently_imported(&pool, &years_key, RESUME_HOURS)
            .await?
            .into_iter()
            .collect();
        dids.retain(|d| !done.contains(d));
        if total_found > dids.len() {
            tracing::info!(
                "resuming: skipping {} repos already imported for {years_key} in the last {RESUME_HOURS}h (--fresh to redo)",
                total_found - dids.len()
            );
        }
    }
    tracing::info!(
        "importing {} repos for {years_key}, {} at a time (max {} per PDS)",
        dids.len(),
        args.parallelism,
        std::env::var("IMPORT_PER_HOST").unwrap_or_else(|_| "3".into())
    );

    bar.set_length(dids.len() as u64);
    bar.set_style(
        ProgressStyle::with_template(
            "{spinner:.cyan} [{elapsed_precise}] {bar:30.cyan/blue} {pos}/{len} ({percent}%) eta {eta} · {msg}",
        )
        .unwrap()
        .progress_chars("━╸ "),
    );
    bar.enable_steady_tick(Duration::from_millis(250));

    let counts = Arc::new(Counts::default());
    let touched = Arc::new(Mutex::new(HashSet::<String>::new()));
    let started = Instant::now();

    // background: periodic stats refresh, and progress lines for log files
    let refresher = {
        let (pool, touched, every) = (pool.clone(), touched.clone(), args.refresh_every);
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(every);
            tick.tick().await;
            loop {
                tick.tick().await;
                if !touched.lock().unwrap().is_empty() {
                    if let Err(e) = refresh(&pool, &touched).await {
                        tracing::warn!("{e:#}");
                    }
                }
            }
        })
    };
    let reporter = (!interactive).then(|| {
        let (bar, counts) = (bar.clone(), counts.clone());
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(LOG_PROGRESS_EVERY);
            tick.tick().await;
            loop {
                tick.tick().await;
                let (pos, len) = (bar.position(), bar.length().unwrap_or(0));
                tracing::info!(
                    "progress: {pos}/{len} ({:.0}%) · eta {} · {}",
                    if len > 0 { pos as f64 * 100.0 / len as f64 } else { 0.0 },
                    indicatif::HumanDuration(bar.eta()),
                    counts.summary()
                );
            }
        })
    });

    stream::iter(dids)
        .map(|did| {
            let (pool, counts, touched, bar) = (pool.clone(), counts.clone(), touched.clone(), bar.clone());
            let years_key = years_key.clone();
            async move {
                let t = Instant::now();
                match import_did(&pool, &did, args.years, &|_| {}).await {
                    Ok(Outcome::Imported { plays, new, source }) => {
                        counts.imported.fetch_add(1, Ordering::Relaxed);
                        counts.plays.fetch_add(plays as u64, Ordering::Relaxed);
                        counts.new_plays.fetch_add(new, Ordering::Relaxed);
                        if source == RepoSource::Hubble {
                            counts.via_hubble.fetch_add(1, Ordering::Relaxed);
                        }
                        if new > 0 {
                            touched.lock().unwrap().insert(did.clone());
                        }
                        tracing::info!(
                            "{did}: {plays} plays (+{new} new) via {source} in {:.1}s",
                            t.elapsed().as_secs_f64()
                        );
                        if let Err(e) = db::mark_imported(&pool, &did, &years_key, plays as i64, &source.to_string()).await {
                            tracing::warn!("{did}: couldn't record progress: {e:#}");
                        }
                    }
                    Ok(Outcome::Empty { source }) => {
                        counts.empty.fetch_add(1, Ordering::Relaxed);
                        if source == RepoSource::Hubble {
                            counts.via_hubble.fetch_add(1, Ordering::Relaxed);
                        }
                        let _ = db::mark_imported(&pool, &did, &years_key, 0, &source.to_string()).await;
                    }
                    Err(e) if e.downcast_ref::<AccountUnavailable>().is_some() => {
                        counts.unavailable.fetch_add(1, Ordering::Relaxed);
                        tracing::info!("{did}: {e}");
                        let _ = db::mark_imported(&pool, &did, &years_key, 0, "unavailable").await;
                    }
                    Err(e) => {
                        counts.failed.fetch_add(1, Ordering::Relaxed);
                        tracing::warn!("{did}: failed: {e:#}");
                    }
                }
                bar.set_message(counts.summary());
                bar.inc(1);
            }
        })
        .buffer_unordered(args.parallelism)
        .collect::<Vec<()>>()
        .await;

    refresher.abort();
    if let Some(r) = reporter {
        r.abort();
    }
    bar.set_message("refreshing stats…");
    refresh(&pool, &touched).await?;
    bar.finish_and_clear();

    tracing::info!(
        "done in {}: {}",
        indicatif::HumanDuration(started.elapsed()),
        counts.summary()
    );
    if counts.failed.load(Ordering::Relaxed) > 0 {
        tracing::info!("re-run the same command to retry failures; finished repos are skipped");
    }
    Ok(())
}
