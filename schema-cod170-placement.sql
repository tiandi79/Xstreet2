ALTER TABLE battle_wins ADD COLUMN placement INTEGER NOT NULL DEFAULT 1;
DROP INDEX IF EXISTS battle_time;
CREATE INDEX IF NOT EXISTS battle_rank ON battle_wins(placement, CASE WHEN placement=1 THEN elapsed_ms ELSE -elapsed_ms END);
