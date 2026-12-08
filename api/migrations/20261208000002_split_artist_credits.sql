-- Split combined credits ("Charli XCX & Lorde") into their artists, so the
-- plays count toward each of them.
--
-- A credit is only split when it has no MusicBrainz id, the whole name is
-- never tagged with one elsewhere ("Earth, Wind & Fire", "Tyler, The Creator"
-- stay whole), and every part is an artist seen on its own somewhere. That
-- keeps "Simon & Garfunkel" or "Florence and the Machine" intact unless
-- "Simon" and "Garfunkel" both exist as artists.
--
-- This migration only defines the function; the API runs it in the background
-- (db::split_artist_credits), since on a full table it takes minutes and a
-- migration would hold a lock on user_plays the whole time.
--
-- The original list is kept in artists_raw, so this can be undone with
-- UPDATE user_plays SET artists = artists_raw WHERE artists_raw IS NOT NULL.

ALTER TABLE user_plays ADD COLUMN IF NOT EXISTS artists_raw JSONB;

-- Returns how many plays changed per user.
CREATE OR REPLACE FUNCTION normalize_artist_credits() RETURNS TABLE (did text, plays bigint)
LANGUAGE plpgsql AS $$
DECLARE
    -- , ; & separate first; words like "and" only split a piece that isn't
    -- an artist itself ("Charli XCX & Christine and the Queens").
    strong CONSTANT text := '\s*[,;&]\s*';
    word CONSTANT text := '\s+(?:\+|/|x|feat\.?|ft\.?|featuring|with|and|vs\.?)\s+';
    sep CONSTANT text := strong || '|' || word;
BEGIN
    -- One run at a time (API background job, manual runs).
    IF NOT pg_try_advisory_xact_lock(hashtext('normalize_artist_credits')) THEN
        RETURN;
    END IF;

    -- Names that are artists on their own: tagged with an id, or with no
    -- separator. Indexed, since every credit piece is looked up here.
    DROP TABLE IF EXISTS pg_temp.known_artists;
    CREATE TEMP TABLE known_artists ON COMMIT DROP AS
    SELECT lower(btrim(a->>'artistName')) AS key, MAX(a->>'artistMbId') AS mb_id
    FROM user_plays, jsonb_array_elements(COALESCE(artists_raw, artists)) a
    WHERE a->>'artistName' IS NOT NULL
      AND (a->>'artistMbId' IS NOT NULL OR a->>'artistName' !~* sep)
    GROUP BY 1;
    CREATE UNIQUE INDEX ON known_artists (key);
    ANALYZE known_artists;

    RETURN QUERY
    WITH candidates AS (
        SELECT id, COALESCE(artists_raw, artists) AS original
        FROM user_plays
        WHERE artists_raw IS NOT NULL OR artists::text ~* sep
    ),
    elements AS (
        SELECT c.id, e.ord, e.a,
               ARRAY(
                   SELECT btrim(w.y)
                   FROM regexp_split_to_table(e.a->>'artistName', strong) WITH ORDINALITY s(x, i)
                   CROSS JOIN LATERAL regexp_split_to_table(
                       btrim(s.x),
                       CASE WHEN EXISTS (SELECT 1 FROM known_artists k WHERE k.key = lower(btrim(s.x)))
                            THEN '[^\s\S]' ELSE word END,
                       'i'
                   ) WITH ORDINALITY w(y, j)
                   WHERE btrim(w.y) <> ''
                   ORDER BY s.i, w.j
               ) AS parts
        FROM candidates c
        CROSS JOIN LATERAL jsonb_array_elements(c.original) WITH ORDINALITY e(a, ord)
    ),
    decided AS (
        SELECT el.*,
               COALESCE(
                   el.a->>'artistMbId' IS NULL
                   AND cardinality(el.parts) > 1
                   AND NOT EXISTS (SELECT 1 FROM known_artists k WHERE k.key = lower(btrim(el.a->>'artistName')))
                   AND (SELECT count(*) FROM unnest(el.parts) p JOIN known_artists k ON k.key = lower(p))
                       = cardinality(el.parts),
                   false
               ) AS split
        FROM elements el
    ),
    expanded AS (
        SELECT d.id, d.ord, 0::bigint AS sub, d.a AS elem
        FROM decided d WHERE NOT d.split
        UNION ALL
        SELECT d.id, d.ord, p.i, jsonb_build_object('artistName', p.name, 'artistMbId', k.mb_id)
        FROM decided d
        CROSS JOIN LATERAL unnest(d.parts) WITH ORDINALITY p(name, i)
        JOIN known_artists k ON k.key = lower(p.name)
        WHERE d.split
    ),
    deduped AS (
        -- One credit per artist per play, so "A" + "A & B" doesn't count A twice.
        SELECT id, ord, sub, elem,
               row_number() OVER (PARTITION BY id, lower(btrim(elem->>'artistName')) ORDER BY ord, sub) AS rn
        FROM expanded
    ),
    target AS (
        SELECT id, jsonb_agg(elem ORDER BY ord, sub) AS artists
        FROM deduped WHERE rn = 1
        GROUP BY id
    ),
    updated AS (
        UPDATE user_plays p
        SET artists_raw = COALESCE(p.artists_raw, p.artists),
            artists = t.artists
        FROM target t
        WHERE p.id = t.id AND p.artists IS DISTINCT FROM t.artists
        RETURNING p.user_did
    )
    SELECT u.user_did, count(*) FROM updated u GROUP BY u.user_did;
END;
$$;
