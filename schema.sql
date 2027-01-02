CREATE TABLE places (
 id TEXT PRIMARY KEY COLLATE NOCASE,
 x INTEGER NOT NULL, z INTEGER NOT NULL,
 plot TEXT NOT NULL, profile TEXT,
 updated INTEGER NOT NULL DEFAULT 0,
 UNIQUE(x,z),
 CHECK(json_extract(plot,'$.id')=id AND json_extract(plot,'$.x')=x AND json_extract(plot,'$.z')=z)
);
CREATE TABLE portraits(url TEXT PRIMARY KEY, image TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS battle_homes (
 browser TEXT PRIMARY KEY NOT NULL,
 handle TEXT NOT NULL REFERENCES places(id)
);
CREATE TABLE IF NOT EXISTS battle_wins (
 browser TEXT PRIMARY KEY NOT NULL,
 handle TEXT REFERENCES places(id),
 elapsed_ms INTEGER NOT NULL CHECK(elapsed_ms > 0),
 placement INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS battle_rank ON battle_wins(placement, CASE WHEN placement=1 THEN elapsed_ms ELSE -elapsed_ms END);

CREATE TABLE IF NOT EXISTS rogue_scores (
  browser TEXT PRIMARY KEY NOT NULL,
  handle TEXT REFERENCES places(id),
  score INTEGER NOT NULL CHECK(score >= 0),
  won INTEGER NOT NULL DEFAULT 0,
  stars INTEGER NOT NULL DEFAULT 1,
  wave INTEGER CHECK(wave >= 1),
  kills INTEGER NOT NULL DEFAULT 0,
  rams INTEGER NOT NULL DEFAULT 0,
  elapsed_ms INTEGER NOT NULL CHECK(elapsed_ms > 0),
  grade TEXT NOT NULL DEFAULT 'B'
);
CREATE INDEX IF NOT EXISTS rogue_wave_rank ON rogue_scores(won DESC, wave DESC, score DESC, elapsed_ms ASC);
