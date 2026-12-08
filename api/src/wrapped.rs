use anyhow::Result;
use chrono::{Datelike, NaiveDate, Weekday};
use serde::{Deserialize, Serialize};
use sqlx::postgres::PgPool;
use sqlx::Row;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct TrackMetadata {
    pub recording_mb_id: Option<String>,
    pub release_name: Option<String>,
    pub release_mb_id: Option<String>,
}

#[derive(Debug)]
pub struct WrappedStats {
    pub total_minutes: f64,
    pub total_plays: u32,
    pub avg_track_length_ms: i32,
    pub listening_diversity: f64,       // unique tracks / total plays
    pub hourly_distribution: [u32; 24], // plays per hour (UTC)
    pub top_hour: u8,                   // hour with most plays (0-23)
    pub longest_session_minutes: u32,   // longest continuous listening session
    pub top_artists: Vec<(String, u32, f64, Option<String>)>,
    pub top_tracks: Vec<((String, String), u32, TrackMetadata)>,
    pub top_track_per_artist: HashMap<String, (String, u32, i32)>, // artist_name -> (track_title, play_count, duration_ms)
    pub new_artists_count: u32,
    pub daily_plays: HashMap<NaiveDate, u32>,
    pub weekday_avg_minutes: f64,
    pub weekend_avg_minutes: f64,
    pub longest_streak: u32,
    pub days_active: u32,
}

/// Calculate wrapped stats directly from database views
pub async fn calculate_wrapped_stats(
    pool: &PgPool,
    user_did: &str,
    year: u32,
) -> Result<WrappedStats> {
    // Get top artists from materialized view
    let artist_stats = sqlx::query(
        r#"
        SELECT artists
        FROM user_artist_stats
        WHERE user_did = $1 AND year = $2
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_optional(pool)
    .await?;

    let top_artists: Vec<(String, u32, f64, Option<String>)> = if let Some(row) = artist_stats {
        let artists_json: serde_json::Value = row.get("artists");
        artists_json
            .as_array()
            .unwrap_or(&vec![])
            .iter()
            .take(10)
            .filter_map(|a| {
                let name = a.get("name")?.as_str()?.to_string();
                let plays = a.get("play_count")?.as_i64()? as u32;
                let duration_ms = a.get("total_duration_ms")?.as_i64()? as f64;
                let minutes = duration_ms / (1000.0 * 60.0);
                let mb_id = a.get("mb_id").and_then(|v| v.as_str()).map(String::from);
                Some((name, plays, minutes, mb_id))
            })
            .collect()
    } else {
        vec![]
    };

    // Get top tracks from materialized view
    let track_stats = sqlx::query(
        r#"
        SELECT tracks
        FROM user_track_stats
        WHERE user_did = $1 AND year = $2
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_optional(pool)
    .await?;

    let top_tracks: Vec<((String, String), u32, TrackMetadata)> = if let Some(row) = track_stats {
        let tracks_json: serde_json::Value = row.get("tracks");
        tracks_json
            .as_array()
            .unwrap_or(&vec![])
            .iter()
            .take(10)
            .filter_map(|t| {
                let track_name = t.get("track_name")?.as_str()?.to_string();
                let artist_name = t.get("artist_name")?.as_str()?.to_string();
                let plays = t.get("play_count")?.as_i64()? as u32;
                let metadata = TrackMetadata {
                    recording_mb_id: t
                        .get("recording_mb_id")
                        .and_then(|v| v.as_str())
                        .map(String::from),
                    release_name: t
                        .get("release_name")
                        .and_then(|v| v.as_str())
                        .map(String::from),
                    release_mb_id: t
                        .get("release_mb_id")
                        .and_then(|v| v.as_str())
                        .map(String::from),
                };
                Some(((track_name, artist_name), plays, metadata))
            })
            .collect()
    } else {
        vec![]
    };

    // Get daily activity from materialized view
    let daily_stats = sqlx::query(
        r#"
        SELECT daily_stats
        FROM user_daily_activity
        WHERE user_did = $1 AND year = $2
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_optional(pool)
    .await?;

    let mut daily_plays: HashMap<NaiveDate, u32> = HashMap::new();
    let mut total_duration_ms = 0i64;

    if let Some(row) = daily_stats {
        let daily_json: serde_json::Value = row.get("daily_stats");
        if let Some(obj) = daily_json.as_object() {
            for (date_str, stats) in obj {
                if let Ok(date) = NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
                    if let Some(plays) = stats.get("plays").and_then(|v| v.as_u64()) {
                        daily_plays.insert(date, plays as u32);
                    }
                    if let Some(duration) = stats.get("duration_ms").and_then(|v| v.as_i64()) {
                        total_duration_ms += duration;
                    }
                }
            }
        }
    }

    // Calculate derived metrics
    let total_minutes = total_duration_ms as f64 / (1000.0 * 60.0);
    let total_plays: u32 = daily_plays.values().sum();
    let days_active = daily_plays.len() as u32;

    // Calculate average track length
    let avg_track_length_ms = if total_plays > 0 {
        (total_duration_ms / total_plays as i64) as i32
    } else {
        0
    };

    // Calculate listening diversity (unique tracks / total plays)
    let unique_tracks: i64 = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT track_name) as count
        FROM user_plays
        WHERE user_did = $1 AND EXTRACT(YEAR FROM played_at) = $2
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_one(pool)
    .await
    .map(|row| row.get::<i64, _>("count"))
    .unwrap_or(0);

    let listening_diversity = if total_plays > 0 {
        unique_tracks as f64 / total_plays as f64
    } else {
        0.0
    };

    // Calculate hourly distribution
    let hourly_stats = sqlx::query(
        r#"
        SELECT
          EXTRACT(HOUR FROM played_at)::INT AS hour,
          COUNT(*) AS play_count
        FROM user_plays
        WHERE user_did = $1
          AND EXTRACT(YEAR FROM played_at) = $2
        GROUP BY EXTRACT(HOUR FROM played_at)::INT
        ORDER BY hour;
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_all(pool)
    .await?;

    let mut hourly_distribution = [0u32; 24];
    for row in hourly_stats {
        let hour: i32 = row.get("hour");
        let count: i64 = row.get("play_count");
        hourly_distribution[hour as usize] = count as u32;
    }

    let top_hour = hourly_distribution
        .iter()
        .enumerate()
        .max_by_key(|(_, &count)| count)
        .map(|(hour, _)| hour as u8)
        .unwrap_or(0);

    // Calculate longest listening session (plays within 6 minutes of each other)
    let session_query = sqlx::query(
        r#"
        WITH sessions AS (
            SELECT
                played_at,
                EXTRACT(EPOCH FROM (played_at - LAG(played_at) OVER (ORDER BY played_at))) AS gap_seconds
            FROM user_plays
            WHERE user_did = $1
              AND EXTRACT(YEAR FROM played_at) = $2
        ),
        session_groups AS (
            SELECT
                played_at,
                SUM(
                    CASE
                        WHEN gap_seconds > 360 OR gap_seconds IS NULL THEN 1
                        ELSE 0
                    END
                ) OVER (ORDER BY played_at) AS session_id
            FROM sessions
        ),
        session_lengths AS (
            SELECT
                session_id,
                EXTRACT(EPOCH FROM (MAX(played_at) - MIN(played_at))) / 60.0 AS duration_minutes
                -- 60.0 ensures DOUBLE PRECISION arithmetic
            FROM session_groups
            GROUP BY session_id
        )
        SELECT
            COALESCE(MAX(duration_minutes)::DOUBLE PRECISION, 0) AS max_session
        FROM session_lengths;
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_one(pool)
    .await?;

    let longest_session_minutes: f64 = session_query.get("max_session");
    let longest_session_minutes = longest_session_minutes.round() as u32;

    // Count unique first artists for new_artists
    let unique_first_artists: i64 = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT lower(btrim((artists->0)->>'artistName'))) as count
        FROM user_plays
        WHERE user_did = $1 AND EXTRACT(YEAR FROM played_at) = $2 AND jsonb_array_length(artists) > 0
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_one(pool)
    .await
    .map(|row| row.get::<i64, _>("count"))
    .unwrap_or(0);

    let new_artists_count = unique_first_artists as u32;

    // Calculate longest streak
    let longest_streak = calculate_longest_streak(&daily_plays);

    // Calculate weekday vs weekend averages
    let mut weekday_days = 0;
    let mut weekend_days = 0;

    for (date, _) in &daily_plays {
        match date.weekday() {
            Weekday::Sat | Weekday::Sun => {
                weekend_days += 1;
            }
            _ => {
                weekday_days += 1;
            }
        }
    }

    // Get weekday/weekend breakdown from database
    let weekday_stats = sqlx::query(
        r#"
        SELECT
            SUM(COALESCE(duration_ms, 210000)) as total_duration_ms
        FROM user_plays
        WHERE user_did = $1
          AND EXTRACT(YEAR FROM played_at) = $2
          AND EXTRACT(DOW FROM played_at) NOT IN (0, 6)
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_one(pool)
    .await?;

    let weekend_stats = sqlx::query(
        r#"
        SELECT
            SUM(COALESCE(duration_ms, 210000)) as total_duration_ms
        FROM user_plays
        WHERE user_did = $1
          AND EXTRACT(YEAR FROM played_at) = $2
          AND EXTRACT(DOW FROM played_at) IN (0, 6)
        "#,
    )
    .bind(user_did)
    .bind(year as i32)
    .fetch_one(pool)
    .await?;

    let weekday_avg_minutes = if weekday_days > 0 {
        let weekday_ms: Option<i64> = weekday_stats.get("total_duration_ms");
        weekday_ms
            .map(|ms| ms as f64 / (1000.0 * 60.0) / weekday_days as f64)
            .unwrap_or(0.0)
    } else {
        0.0
    };

    let weekend_avg_minutes = if weekend_days > 0 {
        let weekend_ms: Option<i64> = weekend_stats.get("total_duration_ms");
        weekend_ms
            .map(|ms| ms as f64 / (1000.0 * 60.0) / weekend_days as f64)
            .unwrap_or(0.0)
    } else {
        0.0
    };

    // Get top track for each artist
    let mut top_track_per_artist: HashMap<String, (String, u32, i32)> = HashMap::new();

    // For each top artist, find their most played track
    for (artist_name, _, _, _) in &top_artists {
        let top_track_result = sqlx::query(
            r#"
            SELECT track_name, COUNT(*) as play_count, MAX(duration_ms) as duration_ms
            FROM user_plays
            WHERE user_did = $1
              AND EXTRACT(YEAR FROM played_at) = $2
              AND lower(btrim((artists->0)->>'artistName')) = lower(btrim($3))
            GROUP BY track_name
            ORDER BY play_count DESC
            LIMIT 1
            "#,
        )
        .bind(user_did)
        .bind(year as i32)
        .bind(artist_name)
        .fetch_optional(pool)
        .await?;

        if let Some(row) = top_track_result {
            let track_name: String = row.get("track_name");
            let play_count: i64 = row.get("play_count");
            let duration_ms: Option<i32> = row.get("duration_ms");
            let duration = duration_ms.unwrap_or(210000);
            top_track_per_artist.insert(
                artist_name.clone(),
                (track_name, play_count as u32, duration),
            );
        }
    }

    Ok(WrappedStats {
        total_minutes,
        total_plays,
        top_artists,
        top_tracks,
        top_track_per_artist,
        new_artists_count,
        daily_plays,
        weekday_avg_minutes,
        weekend_avg_minutes,
        longest_streak,
        days_active,
        avg_track_length_ms,
        listening_diversity,
        hourly_distribution,
        top_hour,
        longest_session_minutes,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct GlobalWrappedStats {
    pub verified_minutes: f64,
    pub total_users: u32,
    pub unique_artists: u32,
    pub unique_tracks: u32,
    pub top_users: Vec<(String, u32, f64)>,
    pub top_artists: Vec<(String, u32, f64, Option<String>)>,
    pub top_tracks: Vec<((String, String), u32, TrackMetadata)>,
    pub user_percentile: Option<UserPercentile>,
    pub distribution: Distribution,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Distribution {
    pub minutes_percentiles: Vec<(i32, f64)>,
    pub plays_percentiles: Vec<(i32, u32)>,
    pub artists_percentiles: Vec<(i32, u32)>,
    pub tracks_percentiles: Vec<(i32, u32)>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct UserPercentile {
    pub total_minutes: i32,
    pub total_plays: i32,
    pub unique_artists: i32,
    pub unique_tracks: i32,
}

pub async fn calculate_global_wrapped_stats(
    pool: &PgPool,
    year: u32,
    user_did: Option<&str>,
) -> Result<GlobalWrappedStats> {
    let year_i32 = year as i32;

    let total_users: i64 = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT user_did) as count
        FROM user_plays
        WHERE EXTRACT(YEAR FROM played_at) = $1
        "#,
    )
    .bind(year_i32)
    .fetch_one(pool)
    .await
    .map(|row| row.get::<i64, _>("count"))?;

    let user_percentile = if let Some(did) = user_did {
        let user_stats: Option<(i64, i64, i64, i64)> = sqlx::query(
            r#"
            SELECT
                COUNT(*) as total_plays,
                COUNT(DISTINCT track_name) as unique_tracks,
                SUM(COALESCE(duration_ms, 210000)) as total_duration_ms,
                (SELECT COUNT(DISTINCT lower(btrim(artist->>'artistName')))
                 FROM user_plays, jsonb_array_elements(artists) as artist
                 WHERE user_did = $2 AND EXTRACT(YEAR FROM played_at) = $1) as unique_artists
            FROM user_plays
            WHERE user_did = $2 AND EXTRACT(YEAR FROM played_at) = $1
            "#,
        )
        .bind(year_i32)
        .bind(did)
        .fetch_optional(pool)
        .await?
        .map(|row| {
            (
                row.get("total_plays"),
                row.get("unique_tracks"),
                row.get("total_duration_ms"),
                row.get("unique_artists"),
            )
        });

        if let Some((user_plays, user_unique_tracks, user_duration_ms, user_unique_artists)) = user_stats {
            let user_minutes = user_duration_ms as f64 / (1000.0 * 60.0);

            let percentile_minutes: i32 = sqlx::query(
                r#"
                SELECT
                    FLOOR(100.0 * COUNT(*) / $1)::INTEGER as percentile
                FROM (
                    SELECT user_did, SUM(COALESCE(duration_ms, 210000)) / 1000.0 / 60.0 as total_minutes
                    FROM user_plays
                    WHERE EXTRACT(YEAR FROM played_at) = $2
                    GROUP BY user_did
                ) user_minutes
                WHERE total_minutes < $3
                "#,
            )
            .bind(total_users)
            .bind(year_i32)
            .bind(user_minutes)
            .fetch_one(pool)
            .await
            .map(|row| row.get::<i32, _>("percentile"))?;

            let percentile_plays: i32 = sqlx::query(
                r#"
                SELECT
                    FLOOR(100.0 * COUNT(*) / $1)::INTEGER as percentile
                FROM (
                    SELECT user_did, COUNT(*) as total_plays
                    FROM user_plays
                    WHERE EXTRACT(YEAR FROM played_at) = $2
                    GROUP BY user_did
                ) user_plays
                WHERE total_plays < $3
                "#,
            )
            .bind(total_users)
            .bind(year_i32)
            .bind(user_plays)
            .fetch_one(pool)
            .await
            .map(|row| row.get::<i32, _>("percentile"))?;

            let percentile_artists: i32 = sqlx::query(
                r#"
                SELECT
                    FLOOR(100.0 * COUNT(*) / $1)::INTEGER as percentile
                FROM (
                    SELECT
                        user_did,
                        COUNT(DISTINCT lower(btrim(artist->>'artistName'))) as unique_artists
                    FROM user_plays, jsonb_array_elements(artists) as artist
                    WHERE EXTRACT(YEAR FROM played_at) = $2
                    GROUP BY user_did
                ) user_artists
                WHERE unique_artists < $3
                "#,
            )
            .bind(total_users)
            .bind(year_i32)
            .bind(user_unique_artists)
            .fetch_one(pool)
            .await
            .map(|row| row.get::<i32, _>("percentile"))?;

            let percentile_tracks: i32 = sqlx::query(
                r#"
                SELECT
                    FLOOR(100.0 * COUNT(*) / $1)::INTEGER as percentile
                FROM (
                    SELECT user_did, COUNT(DISTINCT track_name) as unique_tracks
                    FROM user_plays
                    WHERE EXTRACT(YEAR FROM played_at) = $2
                    GROUP BY user_did
                ) user_tracks
                WHERE unique_tracks < $3
                "#,
            )
            .bind(total_users)
            .bind(year_i32)
            .bind(user_unique_tracks)
            .fetch_one(pool)
            .await
            .map(|row| row.get::<i32, _>("percentile"))?;

            Some(UserPercentile {
                total_minutes: percentile_minutes,
                total_plays: percentile_plays,
                unique_artists: percentile_artists,
                unique_tracks: percentile_tracks,
            })
        } else {
            None
        }
    } else {
        None
    };

    let verified_minutes: f64 = sqlx::query(
        r#"
        SELECT (SUM(COALESCE(duration_ms, 210000)) / 1000.0 / 60.0)::DOUBLE PRECISION as total_minutes
        FROM user_plays
        WHERE EXTRACT(YEAR FROM played_at) = $1
          AND recording_mb_id IS NOT NULL
        "#,
    )
    .bind(year_i32)
    .fetch_one(pool)
    .await
    .map(|row| row.get::<Option<f64>, _>("total_minutes").unwrap_or(0.0))?;

    let unique_artists: i64 = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT lower(btrim(artist->>'artistName'))) as count
        FROM user_plays, jsonb_array_elements(artists) as artist
        WHERE EXTRACT(YEAR FROM played_at) = $1
        "#,
    )
    .bind(year_i32)
    .fetch_one(pool)
    .await
    .map(|row| row.get::<i64, _>("count"))?;

    let unique_tracks: i64 = sqlx::query(
        r#"
        SELECT COUNT(DISTINCT track_name) as count
        FROM user_plays
        WHERE EXTRACT(YEAR FROM played_at) = $1
        "#,
    )
    .bind(year_i32)
    .fetch_one(pool)
    .await
    .map(|row| row.get::<i64, _>("count"))?;

    let top_users: Vec<(String, u32, f64)> = sqlx::query(
        r#"
        SELECT
            user_did,
            COUNT(*) as play_count,
            (SUM(COALESCE(duration_ms, 210000)) / 1000.0 / 60.0)::DOUBLE PRECISION as total_minutes
        FROM user_plays
        WHERE EXTRACT(YEAR FROM played_at) = $1
          AND user_did <> ALL($2)
        GROUP BY user_did
        ORDER BY total_minutes DESC
        LIMIT 5
        "#,
    )
    .bind(year_i32)
    .bind(spotlight_excluded())
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let user_did: String = row.get("user_did");
        let plays: i64 = row.get("play_count");
        let minutes: f64 = row.get("total_minutes");
        (user_did, plays as u32, minutes)
    })
    .collect();

    let top_artists: Vec<(String, u32, f64, Option<String>)> = sqlx::query(
        r#"
        SELECT
            mode() WITHIN GROUP (ORDER BY artist->>'artistName') as name,
            MAX(artist->>'artistMbId') as mb_id,
            COUNT(*) as play_count,
            SUM(COALESCE(duration_ms, 210000)) as total_duration_ms
        FROM user_plays, jsonb_array_elements(artists) as artist
        WHERE EXTRACT(YEAR FROM played_at) = $1
        GROUP BY lower(btrim(artist->>'artistName'))
        ORDER BY play_count DESC
        LIMIT 10
        "#,
    )
    .bind(year_i32)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let name: String = row.get("name");
        let plays: i64 = row.get("play_count");
        let duration_ms: i64 = row.get("total_duration_ms");
        let minutes = duration_ms as f64 / (1000.0 * 60.0);
        let mb_id: Option<String> = row.get("mb_id");
        (name, plays as u32, minutes, mb_id)
    })
    .collect();

    let top_tracks: Vec<((String, String), u32, TrackMetadata)> = sqlx::query(
        r#"
        SELECT
            track_name,
            mode() WITHIN GROUP (ORDER BY (artists->0)->>'artistName') as first_artist,
            COUNT(*) as play_count,
            recording_mb_id,
            release_mb_id,
            release_name
        FROM user_plays
        WHERE EXTRACT(YEAR FROM played_at) = $1
          AND jsonb_array_length(artists) > 0
        GROUP BY track_name, lower(btrim((artists->0)->>'artistName')), recording_mb_id, release_mb_id, release_name
        ORDER BY play_count DESC
        LIMIT 10
        "#,
    )
    .bind(year_i32)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let track_name: String = row.get("track_name");
        let artist_name: String = row.get("first_artist");
        let plays: i64 = row.get("play_count");
        let recording_mb_id: Option<String> = row.get("recording_mb_id");
        let release_mb_id: Option<String> = row.get("release_mb_id");
        let release_name: Option<String> = row.get("release_name");
        let metadata = TrackMetadata {
            recording_mb_id,
            release_name,
            release_mb_id,
        };
        ((track_name, artist_name), plays as u32, metadata)
    })
    .collect();

    let minutes_percentiles: Vec<(i32, f64)> = sqlx::query(
        r#"
        WITH user_minutes AS (
            SELECT user_did, (SUM(COALESCE(duration_ms, 210000)) / 1000.0 / 60.0)::DOUBLE PRECISION as total_minutes
            FROM user_plays
            WHERE EXTRACT(YEAR FROM played_at) = $1
            GROUP BY user_did
            HAVING SUM(COALESCE(duration_ms, 210000)) > 0
        ),
        percentiles AS (
            SELECT
                UNNEST(ARRAY[0,5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95]) as percentile
        ),
        calc AS (
            SELECT
                p.percentile,
                PERCENTILE_CONT(0.01 * p.percentile) WITHIN GROUP (ORDER BY um.total_minutes) as total_minutes
            FROM percentiles p
            CROSS JOIN user_minutes um
            GROUP BY p.percentile
            ORDER BY p.percentile
        )
        SELECT
            percentile,
            CASE WHEN total_minutes IS NULL OR total_minutes < 0 THEN 0 ELSE total_minutes END as total_minutes
        FROM calc
        "#,
    )
    .bind(year_i32)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let percentile: i32 = row.get("percentile");
        let minutes: f64 = row.get("total_minutes");
        (percentile, minutes)
    })
    .collect();

    let plays_percentiles: Vec<(i32, u32)> = sqlx::query(
        r#"
        WITH user_plays AS (
            SELECT user_did, COUNT(*) as total_plays
            FROM user_plays
            WHERE EXTRACT(YEAR FROM played_at) = $1
            GROUP BY user_did
        ),
        percentiles AS (
            SELECT
                UNNEST(ARRAY[0,5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100]) as percentile
        )
        SELECT
            p.percentile,
            PERCENTILE_CONT(0.01 * p.percentile) WITHIN GROUP (ORDER BY up.total_plays)::INTEGER as total_plays
        FROM percentiles p
        CROSS JOIN user_plays up
        GROUP BY p.percentile
        ORDER BY p.percentile
        "#,
    )
    .bind(year_i32)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let percentile: i32 = row.get("percentile");
        let plays: Option<i32> = row.get("total_plays");
        (percentile, plays.unwrap_or(0) as u32)
    })
    .collect();

    let artists_percentiles: Vec<(i32, u32)> = sqlx::query(
        r#"
        WITH user_artists AS (
            SELECT
                user_did,
                COUNT(DISTINCT lower(btrim(artist->>'artistName'))) as unique_artists
            FROM user_plays, jsonb_array_elements(artists) as artist
            WHERE EXTRACT(YEAR FROM played_at) = $1
            GROUP BY user_did
        ),
        percentiles AS (
            SELECT
                UNNEST(ARRAY[0,5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100]) as percentile
        )
        SELECT
            p.percentile,
            PERCENTILE_CONT(0.01 * p.percentile) WITHIN GROUP (ORDER BY ua.unique_artists)::INTEGER as unique_artists
        FROM percentiles p
        CROSS JOIN user_artists ua
        GROUP BY p.percentile
        ORDER BY p.percentile
        "#,
    )
    .bind(year_i32)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let percentile: i32 = row.get("percentile");
        let artists: Option<i32> = row.get("unique_artists");
        (percentile, artists.unwrap_or(0) as u32)
    })
    .collect();

    let tracks_percentiles: Vec<(i32, u32)> = sqlx::query(
        r#"
        WITH user_tracks AS (
            SELECT user_did, COUNT(DISTINCT track_name) as unique_tracks
            FROM user_plays
            WHERE EXTRACT(YEAR FROM played_at) = $1
            GROUP BY user_did
        ),
        percentiles AS (
            SELECT
                UNNEST(ARRAY[0,5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100]) as percentile
        )
        SELECT
            p.percentile,
            PERCENTILE_CONT(0.01 * p.percentile) WITHIN GROUP (ORDER BY ut.unique_tracks)::INTEGER as unique_tracks
        FROM percentiles p
        CROSS JOIN user_tracks ut
        GROUP BY p.percentile
        ORDER BY p.percentile
        "#,
    )
    .bind(year_i32)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| {
        let percentile: i32 = row.get("percentile");
        let tracks: Option<i32> = row.get("unique_tracks");
        (percentile, tracks.unwrap_or(0) as u32)
    })
    .collect();

    Ok(GlobalWrappedStats {
        verified_minutes,
        total_users: total_users as u32,
        unique_artists: unique_artists as u32,
        unique_tracks: unique_tracks as u32,
        top_users,
        top_artists,
        top_tracks,
        user_percentile,
        distribution: Distribution {
            minutes_percentiles,
            plays_percentiles,
            artists_percentiles,
            tracks_percentiles,
        },
    })
}

/// wrapped_cache key for the finished global response. Bump the suffix when its shape changes.
const GLOBAL_CACHE_KEY: &str = "global:v3";

/// The cached global response for a year, with its age in seconds.
pub async fn get_cached_global_wrapped<T: serde::de::DeserializeOwned>(
    pool: &PgPool,
    year: u32,
) -> Result<Option<(T, f64)>> {
    let cached = sqlx::query(
        r#"
        SELECT data,
               EXTRACT(EPOCH FROM NOW() - COALESCE(created_at, 'epoch'))::DOUBLE PRECISION AS age_secs
        FROM wrapped_cache
        WHERE user_did = $1 AND year = $2
        "#,
    )
    .bind(GLOBAL_CACHE_KEY)
    .bind(year as i32)
    .fetch_optional(pool)
    .await?;

    Ok(cached.and_then(|row| {
        let age: f64 = row.get("age_secs");
        serde_json::from_value(row.get("data")).ok().map(|d| (d, age))
    }))
}

pub async fn cache_global_wrapped<T: Serialize>(pool: &PgPool, year: u32, data: &T) -> Result<()> {
    let json_data = serde_json::to_value(data)?;

    sqlx::query(
        r#"
        INSERT INTO wrapped_cache (user_did, year, data)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_did, year)
        DO UPDATE SET data = $3, created_at = NOW()
        "#,
    )
    .bind(GLOBAL_CACHE_KEY)
    .bind(year as i32)
    .bind(json_data)
    .execute(pool)
    .await?;

    Ok(())
}

fn calculate_longest_streak(daily_plays: &HashMap<NaiveDate, u32>) -> u32 {
    let mut dates: Vec<NaiveDate> = daily_plays.keys().copied().collect();
    dates.sort();

    let mut longest = 0;
    let mut current = 0;

    for i in 0..dates.len() {
        if i == 0 {
            current = 1;
        } else {
            let diff = dates[i].signed_duration_since(dates[i - 1]).num_days();
            if diff == 1 {
                current += 1;
            } else {
                longest = longest.max(current);
                current = 1;
            }
        }
    }

    longest.max(current)
}

/// The year before a wrapped's year, for year-over-year comparisons.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviousYear {
    pub year: u32,
    pub total_minutes: f64,
    pub total_plays: u32,
    pub days_active: u32,
    pub longest_streak: u32,
    pub top_hour: u8,
    /// Ranked by plays (index 0 is #1); long enough to find where this
    /// year's favorites used to rank.
    pub top_artists: Vec<PreviousArtist>,
    pub top_tracks: Vec<PreviousTrack>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviousArtist {
    pub name: String,
    pub plays: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviousTrack {
    pub title: String,
    pub artist: String,
    pub plays: u32,
}

/// How many of last year's artists to send, so climbers can be ranked.
const PREVIOUS_ARTISTS: usize = 100;

/// `year`'s summary for comparisons, or None when the user has no plays then.
pub async fn calculate_previous_year(pool: &PgPool, user_did: &str, year: u32) -> Result<Option<PreviousYear>> {
    let artists = sqlx::query("SELECT artists FROM user_artist_stats WHERE user_did = $1 AND year = $2")
        .bind(user_did)
        .bind(year as i32)
        .fetch_optional(pool)
        .await?;
    let Some(row) = artists else {
        return Ok(None);
    };
    let artists_json: serde_json::Value = row.get("artists");
    let top_artists: Vec<PreviousArtist> = artists_json
        .as_array()
        .map(|a| a.as_slice())
        .unwrap_or_default()
        .iter()
        .filter_map(|a| {
            Some(PreviousArtist {
                name: a.get("name")?.as_str()?.to_string(),
                plays: a.get("play_count")?.as_i64()? as u32,
            })
        })
        .take(PREVIOUS_ARTISTS)
        .collect();

    let stats = calculate_wrapped_stats(pool, user_did, year).await?;
    if stats.total_plays == 0 {
        return Ok(None);
    }
    Ok(Some(PreviousYear {
        year,
        total_minutes: stats.total_minutes,
        total_plays: stats.total_plays,
        days_active: stats.days_active,
        longest_streak: stats.longest_streak,
        top_hour: stats.top_hour,
        top_artists,
        top_tracks: stats
            .top_tracks
            .into_iter()
            .take(5)
            .map(|((title, artist), plays, _)| PreviousTrack { title, artist, plays })
            .collect(),
    }))
}

/* ───────────────────────── global extras ───────────────────────── */

/// Fun facts about the whole network and the people in it, for the global deck.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct GlobalExtras {
    pub total_plays: u64,
    /// Plays per month, January first (UTC).
    pub monthly_plays: Vec<u64>,
    /// Plays per weekday, Monday first (UTC).
    pub weekday_plays: Vec<u64>,
    pub busiest_day: Option<BusiestDay>,
    pub top_albums: Vec<GlobalAlbum>,
    /// Artists ranked by how many different people played them.
    pub shared_artists: Vec<SharedArtist>,
    /// The song the most different people played.
    pub shared_track: Option<SharedTrack>,
    /// Artists exactly one person listened to all year.
    pub solo_artists: u64,
    /// Songs (title + first artist) played exactly once across the whole network.
    pub one_play_tracks: u64,
    pub spotlights: Vec<Spotlight>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BusiestDay {
    pub date: String,
    pub plays: u64,
    pub listeners: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalAlbum {
    pub title: String,
    pub artist: String,
    pub plays: u64,
    pub listeners: u64,
    pub release_mb_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedArtist {
    pub name: String,
    pub listeners: u64,
    pub plays: u64,
    pub mb_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedTrack {
    pub title: String,
    pub artist: String,
    pub listeners: u64,
    pub plays: u64,
    pub release_mb_id: Option<String>,
    pub release_name: Option<String>,
}

/// One person's standout stat. `kind` says which; the optional fields carry its details.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Spotlight {
    pub kind: String,
    pub did: String,
    pub value: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub track: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_date: Option<String>,
}

/// DIDs that asked not to be featured in the global deck's people slides
/// (comma-separated in GLOBAL_SPOTLIGHT_EXCLUDE).
pub fn spotlight_excluded() -> Vec<String> {
    std::env::var("GLOBAL_SPOTLIGHT_EXCLUDE")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// A query built with format! from the constants below; no user input is interpolated.
fn dyn_query<'q>(sql: String) -> sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments> {
    sqlx::query(sqlx::AssertSqlSafe(sql))
}

/// A session can't run longer than this; anything longer is a scrobbler stuck on.
const MAX_SESSION_MINUTES: f64 = 24.0 * 60.0;

pub async fn calculate_global_extras(pool: &PgPool, year: u32) -> Result<GlobalExtras> {
    let y = year as i32;
    let excluded = spotlight_excluded();
    // Every query filters on this range (UTC), which can use the played_at index.
    const RANGE: &str = "played_at >= make_timestamptz($1, 1, 1, 0, 0, 0, 'UTC') \
                         AND played_at < make_timestamptz($1 + 1, 1, 1, 0, 0, 0, 'UTC')";
    const UTC_DAY: &str = "(played_at AT TIME ZONE 'UTC')::date";

    let mut monthly_plays = vec![0u64; 12];
    let mut weekday_plays = vec![0u64; 7];
    for row in dyn_query(format!(
        "SELECT EXTRACT(MONTH FROM played_at AT TIME ZONE 'UTC')::INT AS m,
                EXTRACT(ISODOW FROM played_at AT TIME ZONE 'UTC')::INT AS d,
                COUNT(*) AS plays
         FROM user_plays WHERE {RANGE} GROUP BY 1, 2"
    ))
    .bind(y)
    .fetch_all(pool)
    .await?
    {
        let m: i32 = row.get("m");
        let d: i32 = row.get("d");
        let plays = row.get::<i64, _>("plays") as u64;
        if let Some(v) = monthly_plays.get_mut((m - 1) as usize) {
            *v += plays;
        }
        if let Some(v) = weekday_plays.get_mut((d - 1) as usize) {
            *v += plays;
        }
    }
    let total_plays = monthly_plays.iter().sum();

    let busiest_day = dyn_query(format!(
        "SELECT {UTC_DAY}::TEXT AS day, COUNT(*) AS plays, COUNT(DISTINCT user_did) AS listeners
         FROM user_plays WHERE {RANGE} GROUP BY 1 ORDER BY plays DESC LIMIT 1"
    ))
    .bind(y)
    .fetch_optional(pool)
    .await?
    .map(|r| BusiestDay {
        date: r.get("day"),
        plays: r.get::<i64, _>("plays") as u64,
        listeners: r.get::<i64, _>("listeners") as u64,
    });

    let top_albums = dyn_query(format!(
        "SELECT release_name AS title, mode() WITHIN GROUP (ORDER BY (artists->0)->>'artistName') AS artist,
                MAX(release_mb_id) AS release_mb_id,
                COUNT(*) AS plays, COUNT(DISTINCT user_did) AS listeners
         FROM user_plays
         WHERE {RANGE} AND release_name IS NOT NULL AND release_name <> ''
           AND jsonb_array_length(artists) > 0
         GROUP BY release_name, lower(btrim((artists->0)->>'artistName')) ORDER BY plays DESC LIMIT 5"
    ))
    .bind(y)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| GlobalAlbum {
        title: r.get("title"),
        artist: r.get("artist"),
        plays: r.get::<i64, _>("plays") as u64,
        listeners: r.get::<i64, _>("listeners") as u64,
        release_mb_id: r.get("release_mb_id"),
    })
    .collect();

    let shared_artists = dyn_query(format!(
        "SELECT mode() WITHIN GROUP (ORDER BY artist->>'artistName') AS name, MAX(artist->>'artistMbId') AS mb_id,
                COUNT(DISTINCT user_did) AS listeners, COUNT(*) AS plays
         FROM user_plays, jsonb_array_elements(artists) AS artist
         WHERE {RANGE}
         GROUP BY lower(btrim(artist->>'artistName')) ORDER BY listeners DESC, plays DESC LIMIT 5"
    ))
    .bind(y)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| SharedArtist {
        name: r.get("name"),
        mb_id: r.get("mb_id"),
        listeners: r.get::<i64, _>("listeners") as u64,
        plays: r.get::<i64, _>("plays") as u64,
    })
    .collect();

    let shared_track = dyn_query(format!(
        "SELECT track_name, mode() WITHIN GROUP (ORDER BY (artists->0)->>'artistName') AS artist,
                COUNT(DISTINCT user_did) AS listeners, COUNT(*) AS plays,
                MAX(release_mb_id) AS release_mb_id, MAX(release_name) AS release_name
         FROM user_plays
         WHERE {RANGE} AND jsonb_array_length(artists) > 0
         GROUP BY track_name, lower(btrim((artists->0)->>'artistName')) ORDER BY listeners DESC, plays DESC LIMIT 1"
    ))
    .bind(y)
    .fetch_optional(pool)
    .await?
    .map(|r| SharedTrack {
        title: r.get("track_name"),
        artist: r.get("artist"),
        listeners: r.get::<i64, _>("listeners") as u64,
        plays: r.get::<i64, _>("plays") as u64,
        release_mb_id: r.get("release_mb_id"),
        release_name: r.get("release_name"),
    });

    let solo_artists = dyn_query(format!(
        "SELECT COUNT(*) AS n FROM (
            SELECT 1 FROM user_plays, jsonb_array_elements(artists) AS artist
            WHERE {RANGE}
            GROUP BY lower(btrim(artist->>'artistName')) HAVING COUNT(DISTINCT user_did) = 1
         ) a"
    ))
    .bind(y)
    .fetch_one(pool)
    .await?
    .get::<i64, _>("n") as u64;

    let one_play_tracks = dyn_query(format!(
        "SELECT COUNT(*) AS n FROM (
            SELECT 1 FROM user_plays WHERE {RANGE}
            GROUP BY track_name, lower(btrim((artists->0)->>'artistName')) HAVING COUNT(*) = 1
         ) t"
    ))
    .bind(y)
    .fetch_one(pool)
    .await?
    .get::<i64, _>("n") as u64;

    // People. Each query names its winner; $2 is the opt-out list.
    let people = format!("{RANGE} AND user_did <> ALL($2)");
    let mut spotlights = Vec::new();
    let spot = |kind: &str, did: String, value: f64| Spotlight {
        kind: kind.to_string(),
        did,
        value,
        artist: None,
        track: None,
        date: None,
        end_date: None,
    };

    // most days with at least one play
    if let Some(r) = dyn_query(format!(
        "SELECT user_did, COUNT(DISTINCT {UTC_DAY}) AS days FROM user_plays WHERE {people}
         GROUP BY user_did ORDER BY days DESC, COUNT(*) DESC LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .fetch_optional(pool)
    .await?
    {
        spotlights.push(spot("most_days", r.get("user_did"), r.get::<i64, _>("days") as f64));
    }

    // longest run of consecutive days (gaps and islands over distinct days)
    if let Some(r) = dyn_query(format!(
        "WITH days AS (
            SELECT DISTINCT user_did, {UTC_DAY} AS day FROM user_plays WHERE {people}
         ), runs AS (
            SELECT user_did, day,
                   day - (ROW_NUMBER() OVER (PARTITION BY user_did ORDER BY day))::INT AS grp
            FROM days
         )
         SELECT user_did, COUNT(*) AS len, MIN(day)::TEXT AS start_day, MAX(day)::TEXT AS end_day
         FROM runs GROUP BY user_did, grp ORDER BY len DESC, MIN(day) LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .fetch_optional(pool)
    .await?
    {
        let mut s = spot("streak", r.get("user_did"), r.get::<i64, _>("len") as f64);
        s.date = r.get("start_day");
        s.end_date = r.get("end_day");
        spotlights.push(s);
    }

    // longest unbroken session: plays no more than 6 minutes apart, like the personal deck
    if let Some(r) = dyn_query(format!(
        "WITH p AS (
            SELECT user_did, played_at,
                   CASE WHEN played_at - LAG(played_at) OVER w <= INTERVAL '6 minutes' THEN 0 ELSE 1 END AS brk
            FROM user_plays WHERE {people}
            WINDOW w AS (PARTITION BY user_did ORDER BY played_at)
         ), s AS (
            SELECT user_did, played_at,
                   SUM(brk) OVER (PARTITION BY user_did ORDER BY played_at) AS sid
            FROM p
         ), sessions AS (
            SELECT user_did,
                   (EXTRACT(EPOCH FROM MAX(played_at) - MIN(played_at)) / 60.0)::DOUBLE PRECISION AS minutes,
                   (MIN(played_at) AT TIME ZONE 'UTC')::date::TEXT AS day
            FROM s GROUP BY user_did, sid
         )
         SELECT user_did, minutes, day FROM sessions
         WHERE minutes <= $3 ORDER BY minutes DESC LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .bind(MAX_SESSION_MINUTES)
    .fetch_optional(pool)
    .await?
    {
        let mut s = spot("marathon", r.get("user_did"), r.get::<f64, _>("minutes").round());
        s.date = r.get("day");
        spotlights.push(s);
    }

    // most different artists
    if let Some(r) = dyn_query(format!(
        "SELECT user_did, COUNT(DISTINCT lower(btrim(artist->>'artistName'))) AS n
         FROM user_plays, jsonb_array_elements(artists) AS artist WHERE {people}
         GROUP BY user_did ORDER BY n DESC LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .fetch_optional(pool)
    .await?
    {
        spotlights.push(spot("explorer", r.get("user_did"), r.get::<i64, _>("n") as f64));
    }

    // most plays of one artist by one person
    if let Some(r) = dyn_query(format!(
        "SELECT user_did, mode() WITHIN GROUP (ORDER BY artist->>'artistName') AS name, COUNT(*) AS plays
         FROM user_plays, jsonb_array_elements(artists) AS artist WHERE {people}
         GROUP BY user_did, lower(btrim(artist->>'artistName')) ORDER BY plays DESC LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .fetch_optional(pool)
    .await?
    {
        let mut s = spot("superfan", r.get("user_did"), r.get::<i64, _>("plays") as f64);
        s.artist = r.get("name");
        spotlights.push(s);
    }

    // most plays of one song by one person
    if let Some(r) = dyn_query(format!(
        "SELECT user_did, track_name, mode() WITHIN GROUP (ORDER BY (artists->0)->>'artistName') AS artist, COUNT(*) AS plays
         FROM user_plays WHERE {people} AND jsonb_array_length(artists) > 0
         GROUP BY user_did, track_name, lower(btrim((artists->0)->>'artistName')) ORDER BY plays DESC LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .fetch_optional(pool)
    .await?
    {
        let mut s = spot("on_repeat", r.get("user_did"), r.get::<i64, _>("plays") as f64);
        s.track = r.get("track_name");
        s.artist = r.get("artist");
        spotlights.push(s);
    }

    // the year's first play on the network
    if let Some(r) = dyn_query(format!(
        "SELECT user_did, track_name, (artists->0)->>'artistName' AS artist,
                to_char(played_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at
         FROM user_plays WHERE {people} ORDER BY played_at LIMIT 1"
    ))
    .bind(y)
    .bind(&excluded)
    .fetch_optional(pool)
    .await?
    {
        let mut s = spot("first_play", r.get("user_did"), 0.0);
        s.track = r.get("track_name");
        s.artist = r.get("artist");
        s.date = r.get("at");
        spotlights.push(s);
    }

    Ok(GlobalExtras {
        total_plays,
        monthly_plays,
        weekday_plays,
        busiest_day,
        top_albums,
        shared_artists,
        shared_track,
        solo_artists,
        one_play_tracks,
        spotlights,
    })
}
