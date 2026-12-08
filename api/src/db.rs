use anyhow::Result;
use chrono::Utc;
use sqlx::postgres::PgPool;
use sqlx::Row;

use crate::{atproto::ScrobbleRecord, models::*, WrappedData};

pub async fn init_db() -> Result<PgPool> {
    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgresql://localhost/teal_wrapped".to_string());

    let pool = sqlx::postgres::PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await?;

    // Run migrations
    sqlx::migrate!("./migrations").run(&pool).await?;

    Ok(pool)
}

pub async fn get_cached_wrapped(
    pool: &PgPool,
    user_did: &str,
    year: u32,
) -> Result<Option<WrappedData>> {
    let cached = sqlx::query_as::<_, WrappedCache>(
        "SELECT user_did, year, data, created_at FROM wrapped_cache WHERE user_did = $1 AND year = $2",
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_optional(pool)
    .await?;

    Ok(cached.and_then(|c| serde_json::from_value(c.data).ok()))
}

pub async fn cache_wrapped(
    pool: &PgPool,
    user_did: &str,
    year: u32,
    data: &WrappedData,
) -> Result<()> {
    let json_data = serde_json::to_value(data)?;

    sqlx::query(
        r#"
        INSERT INTO wrapped_cache (user_did, year, data)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_did, year)
        DO UPDATE SET data = $3, created_at = NOW()
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .bind(json_data)
    .execute(pool)
    .await?;

    Ok(())
}

pub async fn get_scrobbles_for_year(
    pool: &PgPool,
    user_did: &str,
    year: u32,
) -> Result<Vec<ScrobbleRecord>> {
    let records = sqlx::query_as::<_, UserPlay>(
        r#"
        SELECT id, user_did, uri, track_name, artists,
               recording_mb_id, track_mb_id, release_mb_id, release_name,
               duration_ms, played_at, created_at
        FROM user_plays
        WHERE user_did = $1
          AND EXTRACT(YEAR FROM played_at) = $2
        ORDER BY played_at
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_all(pool)
    .await?;

    let scrobbles = records
        .into_iter()
        .map(|r| {
            let artists_array = r.artists.as_array();

            let artist_names: Vec<String> = artists_array
                .map(|arr| {
                    arr.iter()
                        .filter_map(|a| {
                            a.get("artistName")
                                .and_then(|v| v.as_str())
                                .map(String::from)
                        })
                        .collect()
                })
                .unwrap_or_default();

            let artist_mb_ids: Option<Vec<String>> = artists_array
                .map(|arr| {
                    arr.iter()
                        .filter_map(|a| {
                            a.get("artistMbId")
                                .and_then(|v| v.as_str())
                                .map(String::from)
                        })
                        .collect()
                })
                .filter(|ids: &Vec<String>| !ids.is_empty());

            ScrobbleRecord {
                uri: r.uri,
                cid: String::new(),
                track_name: r.track_name,
                artists: artist_names,
                played_time: Some(r.played_at.to_rfc3339()),
                duration: r.duration_ms.map(|d| d as i64 / 1000),
                recording_mb_id: r.recording_mb_id,
                track_mb_id: r.track_mb_id,
                release_mb_id: r.release_mb_id,
                release_name: r.release_name,
                artist_mb_ids,
            }
        })
        .collect();

    Ok(scrobbles)
}

/// Stores plays and refreshes the stats views, for one user's on-demand fetch.
pub async fn store_user_plays(
    pool: &PgPool,
    user_did: &str,
    scrobbles: &[ScrobbleRecord],
) -> Result<()> {
    insert_user_plays(pool, user_did, scrobbles).await?;
    refresh_user_stats(pool).await?;
    Ok(())
}

/// Inserts plays (skipping ones already stored) without refreshing the stats
/// views, which takes about a minute on a full table: bulk imports refresh
/// once in a while instead of after every user. Returns how many were new.
pub async fn insert_user_plays(
    pool: &PgPool,
    user_did: &str,
    scrobbles: &[ScrobbleRecord],
) -> Result<u64> {
    const BATCH: usize = 2000;

    struct Row {
        uri: String,
        track_name: String,
        artists: serde_json::Value,
        recording_mb_id: Option<String>,
        track_mb_id: Option<String>,
        release_mb_id: Option<String>,
        release_name: Option<String>,
        duration_ms: Option<i32>,
        played_at: chrono::DateTime<Utc>,
    }

    let rows: Vec<Row> = scrobbles
        .iter()
        .filter_map(|scrobble| {
            let played_at = chrono::DateTime::parse_from_rfc3339(scrobble.played_time.as_deref()?)
                .ok()?
                .with_timezone(&Utc);
            let duration_ms = scrobble
                .duration
                // assume already ms if we're given this large of a number
                .map(|d| (d as i32).checked_mul(1000).unwrap_or(d as i32));
            let artists = serde_json::json!(scrobble
                .artists
                .iter()
                .enumerate()
                .map(|(i, name)| {
                    let mb_id = scrobble.artist_mb_ids.as_ref().and_then(|ids| ids.get(i)).cloned();
                    serde_json::json!({ "artistName": name, "artistMbId": mb_id })
                })
                .collect::<Vec<_>>());
            Some(Row {
                uri: scrobble.uri.clone(),
                track_name: scrobble.track_name.clone(),
                artists,
                recording_mb_id: scrobble.recording_mb_id.clone(),
                track_mb_id: scrobble.track_mb_id.clone(),
                release_mb_id: scrobble.release_mb_id.clone(),
                release_name: scrobble.release_name.clone(),
                duration_ms,
                played_at,
            })
        })
        .collect();

    let mut inserted = 0;
    let mut tx = pool.begin().await?;
    for chunk in rows.chunks(BATCH) {
        let result = sqlx::query(
            r#"
            INSERT INTO user_plays (
                user_did, uri, track_name, artists,
                recording_mb_id, track_mb_id, release_mb_id, release_name,
                duration_ms, played_at
            )
            SELECT $1, * FROM UNNEST(
                $2::text[], $3::text[], $4::jsonb[],
                $5::text[], $6::text[], $7::text[], $8::text[],
                $9::int4[], $10::timestamptz[]
            )
            ON CONFLICT (uri) DO NOTHING
            "#,
        )
        .bind(user_did)
        .bind(chunk.iter().map(|r| r.uri.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.track_name.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.artists.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.recording_mb_id.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.track_mb_id.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.release_mb_id.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.release_name.clone()).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.duration_ms).collect::<Vec<_>>())
        .bind(chunk.iter().map(|r| r.played_at).collect::<Vec<_>>())
        .execute(&mut *tx)
        .await?;
        inserted += result.rows_affected();
    }

    // Plays migrated from fm.teal.alpha.feed.play to fm.teal.feed.play exist
    // under both URIs. A single fetch dedupes them, but an earlier import may
    // have stored the legacy copy, so drop legacy rows that now have a
    // current twin (same rule as atproto::dedupe_scrobbles).
    let removed = sqlx::query(
        r#"
        DELETE FROM user_plays a
        WHERE a.user_did = $1
          AND a.uri LIKE 'at://%/fm.teal.alpha.feed.play/%'
          AND EXISTS (
            SELECT 1 FROM user_plays b
            WHERE b.user_did = a.user_did
              AND b.uri LIKE 'at://%/fm.teal.feed.play/%'
              AND b.played_at = a.played_at
              AND lower(b.track_name) = lower(a.track_name)
          )
        "#,
    )
    .bind(user_did)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if removed > 0 {
        tracing::info!("{user_did}: removed {removed} legacy plays duplicated by migrated copies");
    }

    tx.commit().await?;
    Ok(inserted)
}

/// Drops cached wrapped pages for users whose plays changed, so they're
/// rebuilt from the refreshed stats on next view.
pub async fn invalidate_wrapped(pool: &PgPool, dids: &[String]) -> Result<u64> {
    if dids.is_empty() {
        return Ok(0);
    }
    let result = sqlx::query("DELETE FROM wrapped_cache WHERE user_did = ANY($1)")
        .bind(dids)
        .execute(pool)
        .await?;
    Ok(result.rows_affected())
}

/// DIDs a bulk import finished for these years within the last `hours`.
pub async fn recently_imported(pool: &PgPool, years: &str, hours: i64) -> Result<Vec<String>> {
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT did FROM import_state WHERE years = $1 AND finished_at > now() - make_interval(hours => $2::int)",
    )
    .bind(years)
    .bind(hours as i32)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|(d,)| d).collect())
}

/// Records that a bulk import finished `did` for these years.
pub async fn mark_imported(pool: &PgPool, did: &str, years: &str, plays: i64, source: &str) -> Result<()> {
    sqlx::query(
        r#"
        INSERT INTO import_state (did, years, finished_at, plays, source)
        VALUES ($1, $2, now(), $3, $4)
        ON CONFLICT (did, years) DO UPDATE SET finished_at = now(), plays = $3, source = $4
        "#,
    )
    .bind(did)
    .bind(years)
    .bind(plays)
    .bind(source)
    .execute(pool)
    .await?;
    Ok(())
}

/// Splits combined artist credits ("A & B") into their artists (see the
/// split_artist_credits migration), then refreshes the stats views and drops
/// the changed users' cached pages. Takes minutes on a full table but doesn't
/// block reads, so it runs in the background rather than on every refresh.
/// Returns how many plays changed.
pub async fn split_artist_credits(pool: &PgPool) -> Result<i64> {
    let changed: Vec<(String, i64)> = sqlx::query_as("SELECT did, plays FROM normalize_artist_credits()")
        .fetch_all(pool)
        .await?;
    if changed.is_empty() {
        return Ok(0);
    }
    refresh_user_stats(pool).await?;
    let dids: Vec<String> = changed.iter().map(|(d, _)| d.clone()).collect();
    invalidate_wrapped(pool, &dids).await?;
    Ok(changed.iter().map(|(_, n)| n).sum())
}

/// Refresh materialized views with concurrent refresh to allow reads during update
pub async fn refresh_user_stats(pool: &PgPool) -> Result<()> {
    sqlx::query("REFRESH MATERIALIZED VIEW CONCURRENTLY user_artist_stats")
        .execute(pool)
        .await?;

    sqlx::query("REFRESH MATERIALIZED VIEW CONCURRENTLY user_track_stats")
        .execute(pool)
        .await?;

    sqlx::query("REFRESH MATERIALIZED VIEW CONCURRENTLY user_daily_activity")
        .execute(pool)
        .await?;

    Ok(())
}

#[derive(Debug, Clone)]
pub struct SimilarUser {
    pub did: String,
    pub similarity_score: f64,
    pub shared_artists: Vec<String>,
}

/// Find users with similar music taste using artist-level comparison
pub async fn find_similar_users(
    pool: &PgPool,
    user_did: &str,
    year: u32,
    limit: i64,
) -> Result<Vec<SimilarUser>> {
    let rows = sqlx::query(
        r#"
        WITH user_artists AS (
            SELECT
                lower(btrim(artist->>'artistName')) as key,
                mode() WITHIN GROUP (ORDER BY artist->>'artistName') as artist
            FROM user_plays, jsonb_array_elements(artists) as artist
            WHERE user_did = $1
              AND EXTRACT(YEAR FROM played_at) = $2
            GROUP BY 1
        ),
        other_users AS (
            SELECT
                user_did,
                array_agg(DISTINCT lower(btrim(artist->>'artistName'))) as artists
            FROM user_plays, jsonb_array_elements(artists) as artist
            WHERE user_did != $1
              AND EXTRACT(YEAR FROM played_at) = $2
            GROUP BY user_did
        ),
        shared AS (
            SELECT
                ou.user_did,
                ARRAY(
                    SELECT ua.artist FROM user_artists ua
                    WHERE ua.key = ANY(ou.artists)
                ) as shared_artists
            FROM other_users ou
        )
        SELECT
            user_did,
            cardinality(shared_artists) as shared_count,
            shared_artists
        FROM shared
        WHERE cardinality(shared_artists) > 0
        ORDER BY shared_count DESC
        LIMIT $3
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .bind(limit)
    .fetch_all(pool)
    .await?;

    let similar_users = rows
        .into_iter()
        .map(|row| {
            let did: String = row.get("user_did");
            let shared_count: i32 = row.get("shared_count");
            let shared_artists: Vec<String> = row.get("shared_artists");

            SimilarUser {
                did,
                similarity_score: shared_count as f64,
                shared_artists,
            }
        })
        .collect();

    Ok(similar_users)
}
