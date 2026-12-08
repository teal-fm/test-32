-- Group artists case-insensitively ("Charli xcx" and "Charli XCX" are one
-- artist), showing the spelling that was played most.

DROP MATERIALIZED VIEW IF EXISTS user_artist_stats;

CREATE MATERIALIZED VIEW user_artist_stats AS
SELECT
    user_did,
    year,
    jsonb_agg(
        jsonb_build_object(
            'name', artist_name,
            'mb_id', artist_mb_id,
            'play_count', play_count,
            'total_duration_ms', total_duration_ms
        ) ORDER BY play_count DESC
    ) as artists
FROM (
    SELECT
        user_did,
        CAST(DATE_PART('year', played_at) AS INTEGER) as year,
        mode() WITHIN GROUP (ORDER BY artist->>'artistName') as artist_name,
        MAX(artist->>'artistMbId') as artist_mb_id,
        COUNT(*) as play_count,
        SUM(COALESCE(duration_ms, 210000)) as total_duration_ms
    FROM user_plays, jsonb_array_elements(artists) as artist
    GROUP BY user_did, CAST(DATE_PART('year', played_at) AS INTEGER), lower(btrim(artist->>'artistName'))
) artist_plays
GROUP BY user_did, year;

CREATE UNIQUE INDEX idx_user_artist_stats_pk ON user_artist_stats (user_did, year);

DROP MATERIALIZED VIEW IF EXISTS user_track_stats;

CREATE MATERIALIZED VIEW user_track_stats AS
SELECT
    user_did,
    year,
    jsonb_agg(
        jsonb_build_object(
            'track_name', track_name,
            'artist_name', first_artist,
            'recording_mb_id', recording_mb_id,
            'release_mb_id', release_mb_id,
            'release_name', release_name,
            'play_count', play_count
        ) ORDER BY play_count DESC
    ) as tracks
FROM (
    SELECT
        user_did,
        CAST(DATE_PART('year', played_at) AS INTEGER) as year,
        track_name,
        mode() WITHIN GROUP (ORDER BY (artists->0)->>'artistName') as first_artist,
        recording_mb_id,
        release_mb_id,
        release_name,
        COUNT(*) as play_count
    FROM user_plays
    WHERE jsonb_array_length(artists) > 0
    GROUP BY user_did, CAST(DATE_PART('year', played_at) AS INTEGER), track_name,
             lower(btrim((artists->0)->>'artistName')), recording_mb_id, release_mb_id, release_name
) t
GROUP BY user_did, year;

CREATE UNIQUE INDEX idx_user_track_stats_pk ON user_track_stats (user_did, year);

-- Cached wrapped pages (per-user and global) were built with the split
-- artists; drop them so they're rebuilt on next view.
DELETE FROM wrapped_cache;
