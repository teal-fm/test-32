-- Which DIDs a bulk import (import_scrobbles) has finished, per year range,
-- so an interrupted import can resume instead of starting over.
CREATE TABLE IF NOT EXISTS import_state (
    did TEXT NOT NULL,
    years TEXT NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL,
    plays BIGINT NOT NULL DEFAULT 0,
    source TEXT,
    PRIMARY KEY (did, years)
);
