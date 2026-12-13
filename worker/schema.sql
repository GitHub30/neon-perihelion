CREATE TABLE IF NOT EXISTS rankings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL UNIQUE,
  callsign TEXT NOT NULL,
  operation INTEGER NOT NULL CHECK (operation BETWEEN 0 AND 4),
  craft INTEGER NOT NULL CHECK (craft BETWEEN 0 AND 2),
  difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 0 AND 2),
  fleet_size INTEGER NOT NULL CHECK (fleet_size IN (83, 133, 205)),
  score INTEGER NOT NULL CHECK (score > 0 AND score <= 5000000),
  kills INTEGER NOT NULL CHECK (kills >= 0 AND kills <= 10000),
  best_combo INTEGER NOT NULL CHECK (best_combo >= 0 AND best_combo <= 10010),
  wave INTEGER NOT NULL DEFAULT 1 CHECK (wave >= 1 AND wave <= 999),
  elapsed_sec INTEGER NOT NULL CHECK (elapsed_sec >= 5 AND elapsed_sec <= 14400),
  cleared INTEGER NOT NULL DEFAULT 0 CHECK (cleared IN (0, 1)),
  lang TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_rankings_op_score
  ON rankings (operation, score DESC, elapsed_sec ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_rankings_op_diff_score
  ON rankings (operation, difficulty, score DESC, elapsed_sec ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_rankings_global_score
  ON rankings (score DESC, elapsed_sec ASC, id ASC);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_exp
  ON rate_limits (expires_at);
