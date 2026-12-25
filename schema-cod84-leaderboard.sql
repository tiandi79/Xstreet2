CREATE TABLE IF NOT EXISTS battle_homes (
 browser TEXT PRIMARY KEY NOT NULL,
 handle TEXT NOT NULL REFERENCES places(id)
);
CREATE TABLE IF NOT EXISTS battle_wins (
 browser TEXT PRIMARY KEY NOT NULL,
 handle TEXT NOT NULL REFERENCES places(id),
 elapsed_ms INTEGER NOT NULL CHECK(elapsed_ms > 0)
);
CREATE INDEX IF NOT EXISTS battle_time ON battle_wins(elapsed_ms);
