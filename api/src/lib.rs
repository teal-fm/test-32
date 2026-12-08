use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::header,
    response::{IntoResponse, Json, Response},
    routing::get,
    Router,
};
use futures::future::join_all;
use serde::{Deserialize, Serialize};
use sqlx::postgres::PgPool;
use std::collections::HashMap;
use std::net::SocketAddr;
use tokio::fs::File;
use tokio_util::io::ReaderStream;
use tower_http::cors::CorsLayer;
use tracing_subscriber;

pub mod atproto;
pub mod db;
pub mod fanart;
pub mod models;
pub mod og_image;
pub mod repo_fetch;
pub mod wrapped;

fn norm_title(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

fn score_mb_release(release: &serde_json::Value, release_name: Option<&str>) -> i32 {
    let mut score = 0;
    if let Some(rn) = release_name.map(norm_title).filter(|s| !s.is_empty()) {
        if let Some(rt) = release
            .get("title")
            .and_then(|t| t.as_str())
            .map(norm_title)
            .filter(|s| !s.is_empty())
        {
            if rt == rn {
                score += 100;
            } else if rt.contains(&rn) || rn.contains(&rt) {
                score += 40;
            }
        }
    }
    if release.get("status").and_then(|s| s.as_str()) == Some("Official") {
        score += 30;
    }
    if let Some(rg) = release.get("release-group") {
        match rg.get("primary-type").and_then(|p| p.as_str()) {
            Some("Album") => score += 25,
            Some("EP") => score += 15,
            Some("Single") => score += 10,
            _ => {}
        }
        let lower_name = release_name.map(|s| s.to_lowercase()).unwrap_or_default();
        if let Some(sec) = rg.get("secondary-types").and_then(|s| s.as_array()) {
            let is_comp = sec.iter().filter_map(|v| v.as_str()).any(|t| {
                matches!(t, "Compilation" | "Live" | "Remix" | "DJ-mix")
                    && !lower_name.contains(&t.to_lowercase())
            });
            if is_comp {
                score -= 60;
            }
        }
    }
    score
}

async fn lookup_release_from_recording(
    client: &reqwest::Client,
    recording_mb_id: &str,
    release_name: Option<&str>,
) -> Result<Option<String>, reqwest::Error> {
    let url = format!(
        "https://musicbrainz.org/ws/2/recording/{}?fmt=json&inc=releases+release-groups",
        recording_mb_id
    );

    let response = client
        .get(&url)
        .header("User-Agent", "TealWrapped/1.0 (https://teal.fm)")
        .send()
        .await?;

    if !response.status().is_success() {
        return Ok(None);
    }

    let data: serde_json::Value = response.json().await?;
    let releases = data.get("releases").and_then(|r| r.as_array());

    if let Some(releases) = releases {
        let best = releases
            .iter()
            .filter_map(|r| {
                r.get("id")
                    .and_then(|id| id.as_str())
                    .map(|id| (score_mb_release(r, release_name), id))
            })
            .max_by_key(|(s, _)| *s);

        if let Some((_, release_id)) = best {
            return Ok(Some(release_id.to_string()));
        }
    }

    Ok(None)
}

#[derive(Clone)]
struct AppState {
    db: PgPool,
    http_client: reqwest::Client,
    spotify_client_id: String,
    spotify_client_secret: String,
    fanart_api_key: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct WrappedData {
    year: u32,
    total_minutes: f64,
    total_plays: u32,
    top_artists: Vec<TopArtist>,
    top_tracks: Vec<TopTrack>,
    new_artists_count: u32,
    activity_graph: Vec<DayActivity>,
    weekday_avg_minutes: f64,
    weekend_avg_minutes: f64,
    longest_streak: u32,
    days_active: u32,
    pub avg_track_length_ms: i32,
    pub listening_diversity: f64,       // unique tracks / total plays
    pub hourly_distribution: [u32; 24], // plays per hour (UTC)
    pub top_hour: u8,                   // hour with most plays (0-23)
    pub longest_session_minutes: u32,   // longest continuous listening session
    #[serde(skip_serializing_if = "Option::is_none")]
    similar_users: Option<Vec<MusicBuddy>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    profile_picture: Option<String>,
    /// Last year's summary when the user has plays then, for comparisons.
    /// `default` so wrapped data cached before this field still parses.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    previous_year: Option<wrapped::PreviousYear>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GlobalWrappedData {
    year: u32,
    verified_minutes: f64,
    total_users: u32,
    unique_artists: u32,
    unique_tracks: u32,
    top_users: Vec<TopUser>,
    top_artists: Vec<GlobalTopArtist>,
    top_tracks: Vec<TopTrack>,
    #[serde(skip_serializing_if = "Option::is_none")]
    user_percentile: Option<GlobalUserPercentile>,
    distribution: GlobalDistribution,
    #[serde(default)]
    extras: GlobalExtrasData,
    /// Handle and avatar for every DID named in `top_users` and `extras.spotlights`.
    #[serde(default)]
    profiles: HashMap<String, Profile>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct GlobalExtrasData {
    total_plays: u64,
    monthly_plays: Vec<u64>,
    weekday_plays: Vec<u64>,
    busiest_day: Option<wrapped::BusiestDay>,
    top_albums: Vec<wrapped::GlobalAlbum>,
    shared_artists: Vec<SharedArtistData>,
    shared_track: Option<wrapped::SharedTrack>,
    solo_artists: u64,
    one_play_tracks: u64,
    spotlights: Vec<wrapped::Spotlight>,
}

#[derive(Debug, Serialize, Deserialize)]
struct SharedArtistData {
    name: String,
    listeners: u64,
    plays: u64,
    mb_id: Option<String>,
    image_url: Option<String>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct Profile {
    #[serde(skip_serializing_if = "Option::is_none")]
    handle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    avatar: Option<String>,
}

/// A DID's handle and profile picture, each None when it can't be resolved.
async fn resolve_profile(did: &str) -> Profile {
    let handle = match atproto::resolve_did_document(did).await {
        Ok(doc) => doc.handle,
        Err(e) => {
            tracing::debug!("failed to resolve did doc for {}: {}", did, e);
            return Profile::default();
        }
    };
    let avatar = atproto::fetch_profile_picture(did).await.unwrap_or_else(|e| {
        tracing::debug!("failed to fetch pfp for {}: {}", did, e);
        None
    });
    Profile { handle, avatar }
}

#[derive(Debug, Serialize, Deserialize)]
struct GlobalTopArtist {
    name: String,
    plays: u32,
    minutes: f64,
    mb_id: Option<String>,
    image_url: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct GlobalDistribution {
    minutes_percentiles: Vec<(i32, f64)>,
    plays_percentiles: Vec<(i32, u32)>,
    artists_percentiles: Vec<(i32, u32)>,
    tracks_percentiles: Vec<(i32, u32)>,
}

#[derive(Debug, Serialize, Deserialize)]
struct GlobalUserPercentile {
    total_minutes: i32,
    total_plays: i32,
    unique_artists: i32,
    unique_tracks: i32,
}

#[derive(Debug, Serialize, Deserialize)]
struct TopUser {
    did: String,
    plays: u32,
    minutes: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct MusicBuddy {
    did: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    handle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    profile_picture: Option<String>,
    similarity_score: f64,
    shared_artists: Vec<String>,
    shared_artist_count: u32,
}

#[derive(Debug, Serialize, Deserialize)]
struct TopArtist {
    name: String,
    plays: u32,
    minutes: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    mb_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    top_track: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    top_track_plays: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    top_track_duration_ms: Option<i32>,
}

#[derive(Debug, Serialize, Deserialize)]
struct TopTrack {
    title: String,
    artist: String,
    plays: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    recording_mb_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    release_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    release_mb_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct DayActivity {
    date: String,
    plays: u32,
    minutes: f64,
}

#[derive(Debug, Deserialize)]
struct WrappedQuery {
    did: String,
}

#[derive(Debug, Deserialize)]
struct GlobalWrappedQuery {
    did: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OgImageQuery {
    handle: String,
}

async fn previous_year(state: &AppState, did: &str, year: u32) -> Option<wrapped::PreviousYear> {
    let prev = year.checked_sub(1)?;
    match wrapped::calculate_previous_year(&state.db, did, prev).await {
        Ok(p) => p,
        Err(e) => {
            tracing::warn!("failed to calculate {} comparison for {}: {}", prev, did, e);
            None
        }
    }
}

#[axum::debug_handler]
async fn get_wrapped(
    State(state): State<AppState>,
    Path(year): Path<u32>,
    Query(params): Query<WrappedQuery>,
) -> Result<Json<WrappedData>, axum::http::StatusCode> {
    let did = &params.did;

    if let Ok(Some(mut cached)) = db::get_cached_wrapped(&state.db, did, year).await {
        tracing::info!("returning cached data for {} year {}", did, year);
        // Cached wrapped data never expires, but artist photos do (sources
        // change and get better), so re-resolve them. Usually these are
        // artist_images cache hits; after a source change they're refetched.
        let lookups = cached.top_artists.iter().map(|artist| {
            fanart::get_artist_image(
                &state.db,
                artist.mb_id.as_deref(),
                &artist.name,
                &state.spotify_client_id,
                &state.spotify_client_secret,
                &state.fanart_api_key,
            )
        });
        let results = join_all(lookups).await;
        let mut changed = false;
        // Cached before comparisons existed, or before last year's plays
        // were imported: a cheap per-(user, year) view lookup when absent.
        if cached.previous_year.is_none() {
            cached.previous_year = previous_year(&state, did, year).await;
            changed |= cached.previous_year.is_some();
        }
        for (artist, result) in cached.top_artists.iter_mut().zip(results) {
            if let Ok(Some(url)) = result {
                if artist.image_url.as_deref() != Some(url.as_str()) {
                    artist.image_url = Some(url);
                    changed = true;
                }
            }
        }
        if changed {
            if let Err(e) = db::cache_wrapped(&state.db, did, year, &cached).await {
                tracing::warn!("failed to update cached wrapped data: {}", e);
            }
        }
        return Ok(Json(cached));
    }

    // Check if we have any plays in the database
    let has_data = match db::get_scrobbles_for_year(&state.db, did, year).await {
        Ok(db_scrobbles) if !db_scrobbles.is_empty() => {
            tracing::info!(
                "found {} scrobbles in database for {} year {}",
                db_scrobbles.len(),
                did,
                year
            );
            true
        }
        _ => {
            // Fallback to fetching from atproto
            tracing::info!(
                "no scrobbles in database, fetching from atproto for {} year {}",
                did,
                year
            );
            let fetched_scrobbles = atproto::fetch_scrobbles(did, year).await.map_err(|e| {
                tracing::error!("failed to fetch scrobbles: {}", e);
                axum::http::StatusCode::INTERNAL_SERVER_ERROR
            })?;

            // Store all play records for similarity matching
            if let Err(e) = db::store_user_plays(&state.db, did, &fetched_scrobbles).await {
                tracing::warn!("failed to store user plays: {}", e);
            }

            !fetched_scrobbles.is_empty()
        }
    };

    if !has_data {
        return Err(axum::http::StatusCode::NOT_FOUND);
    }

    let stats = wrapped::calculate_wrapped_stats(&state.db, did, year)
        .await
        .map_err(|e| {
            tracing::error!("failed to calculate wrapped stats: {}", e);
            axum::http::StatusCode::INTERNAL_SERVER_ERROR
        })?;

    let mut top_artists = Vec::new();
    for (name, plays, minutes, mb_id) in stats.top_artists {
        let (top_track, top_track_plays, top_track_duration_ms) = stats
            .top_track_per_artist
            .get(&name)
            .map(|(track, count, duration)| (Some(track.clone()), Some(*count), Some(*duration)))
            .unwrap_or((None, None, None));

        let image_url = match fanart::get_artist_image(
            &state.db,
            mb_id.as_deref(),
            &name,
            &state.spotify_client_id,
            &state.spotify_client_secret,
            &state.fanart_api_key,
        )
        .await
        {
            Ok(url) => {
                if url.is_none() {
                    tracing::debug!("no image found for {}", name);
                }
                url
            }
            Err(e) => {
                tracing::error!("failed to fetch artist image for {}: {}", name, e);
                None
            }
        };

        top_artists.push(TopArtist {
            name,
            plays,
            minutes,
            mb_id,
            image_url,
            top_track,
            top_track_plays,
            top_track_duration_ms,
        });
    }

    let top_tracks = stats
        .top_tracks
        .into_iter()
        .map(|((title, artist), plays, metadata)| TopTrack {
            title,
            artist,
            plays,
            recording_mb_id: metadata.recording_mb_id,
            release_name: metadata.release_name,
            release_mb_id: metadata.release_mb_id,
        })
        .collect();

    let mut activity_graph: Vec<DayActivity> = stats
        .daily_plays
        .into_iter()
        .map(|(date, plays)| DayActivity {
            date: date.to_string(),
            plays,
            minutes: plays as f64 * 3.5,
        })
        .collect();

    // Sort by date to ensure chronological order for calendar generation
    activity_graph.sort_by(|a, b| a.date.cmp(&b.date));

    // Find similar users (music buddies) and resolve their profiles
    let similar_users = match db::find_similar_users(&state.db, did, year, 3).await {
        Ok(users) => {
            let mut buddies = Vec::new();
            for u in users {
                let profile = resolve_profile(&u.did).await;
                buddies.push(MusicBuddy {
                    did: u.did,
                    handle: profile.handle,
                    profile_picture: profile.avatar,
                    similarity_score: u.similarity_score,
                    shared_artist_count: u.shared_artists.len() as u32,
                    shared_artists: u.shared_artists,
                });
            }
            Some(buddies)
        }
        Err(e) => {
            tracing::warn!("failed to find similar users: {}", e);
            None
        }
    };

    // Fetch profile picture from AT Protocol
    let profile_picture = match atproto::fetch_profile_picture(did).await {
        Ok(url) => {
            if url.is_some() {
                tracing::info!("fetched profile picture for {}", did);
            }
            url
        }
        Err(e) => {
            tracing::warn!("failed to fetch profile picture for {}: {}", did, e);
            None
        }
    };

    let data = WrappedData {
        year,
        total_minutes: stats.total_minutes,
        total_plays: stats.total_plays,
        top_artists,
        top_tracks,
        new_artists_count: stats.new_artists_count,
        activity_graph,
        weekday_avg_minutes: stats.weekday_avg_minutes,
        weekend_avg_minutes: stats.weekend_avg_minutes,
        longest_streak: stats.longest_streak,
        days_active: stats.days_active,
        similar_users,
        avg_track_length_ms: stats.avg_track_length_ms,
        listening_diversity: stats.listening_diversity,
        hourly_distribution: stats.hourly_distribution,
        top_hour: stats.top_hour,
        longest_session_minutes: stats.longest_session_minutes,
        profile_picture,
        previous_year: previous_year(&state, did, year).await,
    };

    if let Err(e) = db::cache_wrapped(&state.db, did, year, &data).await {
        tracing::warn!("failed to cache wrapped data: {}", e);
    }

    Ok(Json(data))
}

/// How long a computed global response is served before it is rebuilt in the background.
const GLOBAL_CACHE_TTL_SECS: f64 = 30.0 * 60.0;

/// Only one global rebuild runs at a time; it is heavy SQL plus image and MusicBrainz lookups.
static GLOBAL_REBUILD: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn global_json(data: GlobalWrappedData) -> Response {
    (
        [(header::CACHE_CONTROL, "public, max-age=300")],
        Json(data),
    )
        .into_response()
}

async fn rebuild_global_wrapped(
    state: &AppState,
    year: u32,
) -> Result<GlobalWrappedData, axum::http::StatusCode> {
    tracing::info!("calculating global wrapped stats for year {}", year);
    let data = build_global_wrapped(state, year, None).await?;
    if let Err(e) = wrapped::cache_global_wrapped(&state.db, year, &data).await {
        tracing::warn!("failed to cache global wrapped data: {}", e);
    }
    Ok(data)
}

#[axum::debug_handler]
async fn get_global_wrapped(
    State(state): State<AppState>,
    Path(year): Path<u32>,
    Query(params): Query<GlobalWrappedQuery>,
) -> Result<Response, axum::http::StatusCode> {
    // A per-user percentile can't come from the shared cache.
    if let Some(did) = params.did.as_deref() {
        let data = build_global_wrapped(&state, year, Some(did)).await?;
        return Ok(Json(data).into_response());
    }

    match wrapped::get_cached_global_wrapped::<GlobalWrappedData>(&state.db, year).await {
        Ok(Some((data, age_secs))) => {
            // Serve what we have; refresh stale data in the background so no request waits.
            if age_secs > GLOBAL_CACHE_TTL_SECS {
                if let Ok(guard) = GLOBAL_REBUILD.try_lock() {
                    let state = state.clone();
                    tokio::spawn(async move {
                        let _guard = guard;
                        let _ = rebuild_global_wrapped(&state, year).await;
                    });
                }
            }
            return Ok(global_json(data));
        }
        Ok(None) => {}
        Err(e) => tracing::warn!("failed to read global wrapped cache: {}", e),
    }

    // Cold cache: the first request builds it, concurrent ones wait and then read it.
    let _guard = GLOBAL_REBUILD.lock().await;
    if let Ok(Some((data, _))) = wrapped::get_cached_global_wrapped::<GlobalWrappedData>(&state.db, year).await {
        return Ok(global_json(data));
    }
    Ok(global_json(rebuild_global_wrapped(&state, year).await?))
}

async fn build_global_wrapped(
    state: &AppState,
    year: u32,
    user_did: Option<&str>,
) -> Result<GlobalWrappedData, axum::http::StatusCode> {
    let stats = wrapped::calculate_global_wrapped_stats(&state.db, year, user_did)
        .await
        .map_err(|e| {
            tracing::error!("failed to calculate global wrapped stats: {}", e);
            axum::http::StatusCode::INTERNAL_SERVER_ERROR
        })?;

    let top_users: Vec<TopUser> = stats
        .top_users
        .into_iter()
        .map(|(did, plays, minutes)| TopUser {
            did,
            plays,
            minutes,
        })
        .collect();

    // The extras are a bonus: if they fail, the rest of the deck still works.
    let extras = wrapped::calculate_global_extras(&state.db, year)
        .await
        .unwrap_or_else(|e| {
            tracing::error!("failed to calculate global extras: {}", e);
            wrapped::GlobalExtras::default()
        });

    let mut dids: Vec<&str> = top_users
        .iter()
        .map(|u| u.did.as_str())
        .chain(extras.spotlights.iter().map(|s| s.did.as_str()))
        .collect();
    dids.sort_unstable();
    dids.dedup();
    let profiles: HashMap<String, Profile> = futures::future::join_all(
        dids.into_iter()
            .map(|did| async move { (did.to_string(), resolve_profile(did).await) }),
    )
    .await
    .into_iter()
    .collect();

    let spotify_client_id = std::env::var("SPOTIFY_CLIENT_ID").unwrap_or_default();
    let spotify_client_secret = std::env::var("SPOTIFY_CLIENT_SECRET").unwrap_or_default();
    let fanart_api_key = std::env::var("FANART_API_KEY").unwrap_or_default();

    let mut shared_artists = Vec::new();
    for a in extras.shared_artists {
        let image_url = fanart::get_artist_image(
            &state.db,
            a.mb_id.as_deref(),
            &a.name,
            &spotify_client_id,
            &spotify_client_secret,
            &fanart_api_key,
        )
        .await
        .unwrap_or_else(|e| {
            tracing::warn!("failed to fetch image for {}: {}", a.name, e);
            None
        });
        shared_artists.push(SharedArtistData {
            name: a.name,
            listeners: a.listeners,
            plays: a.plays,
            mb_id: a.mb_id,
            image_url,
        });
    }
    let extras = GlobalExtrasData {
        total_plays: extras.total_plays,
        monthly_plays: extras.monthly_plays,
        weekday_plays: extras.weekday_plays,
        busiest_day: extras.busiest_day,
        top_albums: extras.top_albums,
        shared_artists,
        shared_track: extras.shared_track,
        solo_artists: extras.solo_artists,
        one_play_tracks: extras.one_play_tracks,
        spotlights: extras.spotlights,
    };

    let mut top_artists: Vec<GlobalTopArtist> = Vec::new();
    for (name, plays, minutes, mb_id) in stats.top_artists {
        let image_url = match fanart::get_artist_image(
            &state.db,
            mb_id.as_deref(),
            &name,
            &spotify_client_id,
            &spotify_client_secret,
            &fanart_api_key,
        )
        .await
        {
            Ok(url) => url,
            Err(e) => {
                tracing::warn!("failed to fetch image for {}: {}", name, e);
                None
            }
        };

        top_artists.push(GlobalTopArtist {
            name,
            plays,
            minutes,
            mb_id,
            image_url,
        });
    }

    let top_tracks: Vec<TopTrack> = {
        let futures: Vec<_> = stats
            .top_tracks
            .into_iter()
            .map(|((title, artist), plays, metadata)| {
                let value = state.http_client.clone();
                async move {
                    let mut release_mb_id = metadata.release_mb_id;

                    if release_mb_id.is_none() {
                        if let Some(ref recording_mb_id) = metadata.recording_mb_id {
                            match lookup_release_from_recording(
                                &value,
                                recording_mb_id,
                                metadata.release_name.as_deref(),
                            )
                            .await
                            {
                                Ok(Some(id)) => release_mb_id = Some(id),
                                Ok(None) => {
                                    tracing::debug!(
                                        "no release found for recording {}",
                                        recording_mb_id
                                    )
                                }
                                Err(e) => tracing::warn!(
                                    "failed to lookup release for {}: {}",
                                    recording_mb_id,
                                    e
                                ),
                            }
                        }
                    }

                    TopTrack {
                        title,
                        artist,
                        plays,
                        recording_mb_id: metadata.recording_mb_id,
                        release_name: metadata.release_name,
                        release_mb_id,
                    }
                }
            })
            .collect();

        futures::future::join_all(futures).await
    };

    let user_percentile = stats.user_percentile.map(|p| GlobalUserPercentile {
        total_minutes: p.total_minutes,
        total_plays: p.total_plays,
        unique_artists: p.unique_artists,
        unique_tracks: p.unique_tracks,
    });

    let distribution = GlobalDistribution {
        minutes_percentiles: stats.distribution.minutes_percentiles,
        plays_percentiles: stats.distribution.plays_percentiles,
        artists_percentiles: stats.distribution.artists_percentiles,
        tracks_percentiles: stats.distribution.tracks_percentiles,
    };

    let data = GlobalWrappedData {
        year,
        verified_minutes: stats.verified_minutes,
        total_users: stats.total_users,
        unique_artists: stats.unique_artists,
        unique_tracks: stats.unique_tracks,
        top_users,
        top_artists,
        top_tracks,
        user_percentile,
        distribution,
        extras,
        profiles,
    };

    Ok(data)
}

async fn health_check() -> &'static str {
    "ok"
}

/// A card on disk never changes until the version below is bumped, so CDNs
/// (the Pages /og function) may keep it for a year; browsers recheck daily.
const OG_CACHE_FINAL: &str = "public, max-age=86400, s-maxage=31536000";
const OG_CACHE_EMPTY: &str = "public, max-age=300, s-maxage=300";

#[axum::debug_handler]
async fn get_og_image(
    State(state): State<AppState>,
    Path(year): Path<u32>,
    Query(params): Query<OgImageQuery>,
) -> Result<Response, axum::http::StatusCode> {
    let handle = params.handle.trim().trim_start_matches('@');
    if !is_valid_identifier(handle) {
        return Err(axum::http::StatusCode::BAD_REQUEST);
    }

    // Cached on disk; bump the version when the design changes so old cards regenerate
    // (and VERSION in functions/og/[year]/[file].js, so edges drop the old ones).
    // The identifier is validated above, so the file name can't leave ./images/og.
    let cache_dir = std::path::Path::new("./images/og");
    let safe_handle = handle.replace(['.', ':'], "_");
    let cache_path = cache_dir.join(format!("{}_{}_v2.png", safe_handle, year));

    if cache_path.exists() {
        tracing::info!("serving cached OG image for {} (year {})", handle, year);
        let file = File::open(&cache_path)
            .await
            .map_err(|_| axum::http::StatusCode::INTERNAL_SERVER_ERROR)?;
        return Ok(Response::builder()
            .header(header::CONTENT_TYPE, "image/png")
            .header(header::CACHE_CONTROL, OG_CACHE_FINAL)
            .body(Body::from_stream(ReaderStream::new(file)))
            .unwrap());
    }

    let did = atproto::resolve_handle_to_did(handle).await.map_err(|e| {
        tracing::error!("failed to resolve handle {}: {}", handle, e);
        axum::http::StatusCode::NOT_FOUND
    })?;

    // Links may use a DID; show the handle on the card when there is one.
    let display = if handle.starts_with("did:") {
        atproto::resolve_handle(&did).await.ok().flatten().unwrap_or_else(|| handle.to_string())
    } else {
        handle.to_string()
    };

    let card = match db::get_cached_wrapped(&state.db, &did, year).await {
        Ok(Some(d)) => og_card_from_cache(&state, &display, year, d).await,
        _ => og_card_from_stats(&state, &display, &did, year).await,
    };

    tracing::info!(
        "generating OG image for {} (year {}): {} artists, {} tracks",
        handle,
        year,
        card.artists.len(),
        card.tracks.len()
    );

    let image_bytes = og_image::generate_og_image(&card).await.map_err(|e| {
        tracing::error!("failed to generate OG image: {}", e);
        axum::http::StatusCode::INTERNAL_SERVER_ERROR
    })?;

    // Only keep cards that had something to show; an empty year may fill in later.
    if !card.artists.is_empty() {
        if let Err(e) = tokio::fs::create_dir_all(cache_dir).await {
            tracing::warn!("failed to create og_images cache directory: {}", e);
        } else if let Err(e) = tokio::fs::write(&cache_path, &image_bytes).await {
            tracing::warn!("failed to cache OG image to disk: {}", e);
        }
    }

    // An empty card isn't kept on disk either, so don't let the edge hold it long.
    let cache_control = if card.artists.is_empty() { OG_CACHE_EMPTY } else { OG_CACHE_FINAL };
    Ok(Response::builder()
        .header(header::CONTENT_TYPE, "image/png")
        .header(header::CACHE_CONTROL, cache_control)
        .body(Body::from(image_bytes))
        .unwrap())
}

/// An atproto handle or DID: 1–253 chars of `[A-Za-z0-9.:_-]`, not starting with '.'.
fn is_valid_identifier(id: &str) -> bool {
    (1..=253).contains(&id.len())
        && !id.starts_with('.')
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | ':' | '_' | '-'))
}

async fn og_artist_image(state: &AppState, mb_id: Option<&str>, name: &str) -> Option<String> {
    fanart::get_artist_image(
        &state.db,
        mb_id,
        name,
        &state.spotify_client_id,
        &state.spotify_client_secret,
        &state.fanart_api_key,
    )
    .await
    .ok()
    .flatten()
}

async fn og_card_from_cache(state: &AppState, handle: &str, year: u32, d: WrappedData) -> og_image::OgCard {
    // Resolve photos fresh (cache hits, usually): the cached wrapped data may
    // hold paths from older, staler image sources.
    let top: Vec<_> = d.top_artists.into_iter().take(5).collect();
    let fresh = join_all(top.iter().map(|a| og_artist_image(state, a.mb_id.as_deref(), &a.name))).await;
    let artists = top
        .into_iter()
        .zip(fresh)
        .map(|(a, image)| og_image::OgArtist { name: a.name, plays: a.plays, image: image.or(a.image_url) })
        .collect();
    og_image::OgCard {
        handle: handle.to_string(),
        year,
        total_minutes: d.total_minutes,
        total_plays: d.total_plays,
        avatar: d.profile_picture,
        artists,
        tracks: d
            .top_tracks
            .into_iter()
            .take(5)
            .map(|t| og_image::OgTrack { title: t.title, artist: t.artist, release_mb_id: t.release_mb_id })
            .collect(),
    }
}

async fn og_card_from_stats(state: &AppState, handle: &str, did: &str, year: u32) -> og_image::OgCard {
    let mut card = og_image::OgCard {
        handle: handle.to_string(),
        year,
        total_minutes: 0.0,
        total_plays: 0,
        avatar: atproto::fetch_profile_picture(did).await.ok().flatten(),
        artists: Vec::new(),
        tracks: Vec::new(),
    };
    let Ok(stats) = wrapped::calculate_wrapped_stats(&state.db, did, year).await else {
        return card;
    };
    card.total_minutes = stats.total_minutes;
    card.total_plays = stats.total_plays;
    for (name, plays, _minutes, mb_id) in stats.top_artists.into_iter().take(5) {
        let image = og_artist_image(state, mb_id.as_deref(), &name).await;
        card.artists.push(og_image::OgArtist { name, plays, image });
    }
    card.tracks = stats
        .top_tracks
        .into_iter()
        .take(5)
        .map(|((title, artist), _plays, metadata)| og_image::OgTrack {
            title,
            artist,
            release_mb_id: metadata.release_mb_id,
        })
        .collect();
    card
}

async fn serve_image(Path(filename): Path<String>) -> Result<Response, axum::http::StatusCode> {
    let filepath = std::path::PathBuf::from("./images").join(&filename);

    // Security: prevent path traversal
    if !filepath.starts_with("./images") {
        return Err(axum::http::StatusCode::BAD_REQUEST);
    }

    let file = File::open(&filepath)
        .await
        .map_err(|_| axum::http::StatusCode::NOT_FOUND)?;

    // Determine content type from extension
    let content_type = if filename.ends_with(".png") {
        "image/png"
    } else if filename.ends_with(".webp") {
        "image/webp"
    } else {
        "image/jpeg"
    };

    let stream = ReaderStream::new(file);
    let body = Body::from_stream(stream);

    Ok(Response::builder()
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, "public, max-age=2592000") // 30 days
        .body(body)
        .unwrap())
}

pub async fn run() {
    tracing_subscriber::fmt()
        .with_env_filter("teal_wrapped_api=debug,tower_http=debug")
        .init();

    let db = db::init_db().await.expect("failed to initialize database");
    tracing::info!("database initialized");

    // Split combined artist credits now and then, so plays stored since the
    // last run (and artists newly seen on their own) get picked up.
    let split_db = db.clone();
    tokio::spawn(async move {
        loop {
            let started = std::time::Instant::now();
            match db::split_artist_credits(&split_db).await {
                Ok(n) => tracing::info!(
                    "split combined artist credits on {n} plays in {:.0}s",
                    started.elapsed().as_secs_f64()
                ),
                Err(e) => tracing::warn!("failed to split combined artist credits: {e}"),
            }
            tokio::time::sleep(std::time::Duration::from_secs(6 * 60 * 60)).await;
        }
    });

    let spotify_client_id = std::env::var("SPOTIFY_CLIENT_ID").unwrap_or_default();
    let spotify_client_secret = std::env::var("SPOTIFY_CLIENT_SECRET").unwrap_or_default();
    let fanart_api_key = std::env::var("FANART_API_KEY").unwrap_or_default();

    if spotify_client_id.is_empty() && fanart_api_key.is_empty() {
        tracing::warn!(
            "Neither SPOTIFY_CLIENT_ID nor FANART_API_KEY set, artist images will not be fetched"
        );
    }

    let state = AppState {
        db,
        http_client: reqwest::Client::new(),
        spotify_client_id,
        spotify_client_secret,
        fanart_api_key,
    };

    let app = Router::new()
        .route("/health", get(health_check))
        .route("/api/wrapped/:year", get(get_wrapped))
        .route("/api/wrapped/:year/og", get(get_og_image))
        .route("/api/global-wrapped/:year", get(get_global_wrapped))
        .route("/images/:filename", get(serve_image))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 3001));
    tracing::info!("listening on {}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}

#[cfg(test)]
mod og_tests {
    use super::is_valid_identifier;

    #[test]
    fn og_identifiers() {
        assert!(is_valid_identifier("mmatt.net"));
        assert!(is_valid_identifier("did:plc:tas6hj2xjrqben5653v5kohk"));
        for bad in ["", "../etc", "/etc/passwd", "a/b", ".hidden", "a b", "x\\y", &"a".repeat(254)] {
            assert!(!is_valid_identifier(bad), "{bad:?} should be rejected");
        }
    }
}
