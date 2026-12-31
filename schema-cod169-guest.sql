-- Preserve rowid for equal-time rankings.
CREATE TABLE battle_wins_new (
 browser TEXT PRIMARY KEY NOT NULL,
 handle TEXT REFERENCES places(id),
 elapsed_ms INTEGER NOT NULL CHECK(elapsed_ms > 0)
);
INSERT INTO battle_wins_new(rowid,browser,handle,elapsed_ms)
 SELECT rowid,browser,handle,elapsed_ms FROM battle_wins;
DROP TABLE battle_wins;
ALTER TABLE battle_wins_new RENAME TO battle_wins;
CREATE INDEX battle_time ON battle_wins(elapsed_ms);
