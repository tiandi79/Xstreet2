-- SQLite lacks ADD COLUMN IF NOT EXISTS. Before each run check:
-- SELECT count(*) FROM pragma_table_info('rogue_scores') WHERE name='wave';
-- Run this file only for 0. For 1 skip ALTER and run just the repeatable tail below.
ALTER TABLE rogue_scores ADD COLUMN wave INTEGER CHECK(wave >= 1);

UPDATE rogue_scores SET wave=CASE WHEN won THEN 5 ELSE stars END WHERE wave IS NULL;
CREATE INDEX IF NOT EXISTS rogue_wave_rank ON rogue_scores(won DESC, wave DESC, score DESC, elapsed_ms ASC);
