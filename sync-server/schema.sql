-- One row per library. Only a hash of the sync code is kept.
CREATE TABLE IF NOT EXISTS libs (lib TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
-- rev: when this row last changed, counted per library. base: the rev the sender had seen.
CREATE TABLE IF NOT EXISTS items (
  lib TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
  rev INTEGER NOT NULL, base INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL,
  PRIMARY KEY (lib, kind, id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS items_by_rev ON items (lib, rev);
-- Every version that was replaced or deleted, so nothing is ever really lost.
CREATE TABLE IF NOT EXISTS history (
  lib TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL,
  saved TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
