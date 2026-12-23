-- Pantry: lists, categories, items, and the day's write count.
-- Ids are random text made by the Worker. No id is a counter or a position.

CREATE TABLE lists (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  created_on   TEXT NOT NULL,              -- day, YYYY-MM-DD (UTC)
  last_used_on TEXT NOT NULL,              -- day; written at most once a day
  version      INTEGER NOT NULL DEFAULT 1  -- goes up by one on every change
) STRICT, WITHOUT ROWID;

-- The daily cleanup finds lists by their last-used day.
CREATE INDEX lists_last_used_on ON lists (last_used_on);

CREATE TABLE categories (
  id       TEXT PRIMARY KEY,
  list_id  TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  name     TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  position INTEGER NOT NULL,
  UNIQUE (list_id, name)
) STRICT, WITHOUT ROWID;

CREATE TABLE items (
  id          TEXT PRIMARY KEY,
  list_id     TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  note        TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  done        INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position    INTEGER NOT NULL             -- stored with gaps, so one move writes one row
) STRICT, WITHOUT ROWID;

CREATE INDEX items_list ON items (list_id, category_id, position);

-- Rows written per day, counted by the Worker before each change runs.
CREATE TABLE usage (
  day           TEXT PRIMARY KEY,          -- YYYY-MM-DD (UTC)
  rows_written  INTEGER NOT NULL DEFAULT 0,
  lists_created INTEGER NOT NULL DEFAULT 0
) STRICT, WITHOUT ROWID;
