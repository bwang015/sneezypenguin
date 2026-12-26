-- Dynamic Capy sight words and Wandering Panda word progress.
-- Idempotent: safe to apply more than once. Public labels only.

CREATE TABLE IF NOT EXISTS capy_sight_words (
  word TEXT PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0,
  source TEXT DEFAULT 'manual',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wp_words (
  hanzi TEXT PRIMARY KEY,
  pinyin TEXT NOT NULL,
  english TEXT NOT NULL,
  breakdown TEXT,
  city TEXT DEFAULT 'custom',
  active INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0,
  source TEXT DEFAULT 'seed',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wp_progress (
  hanzi TEXT PRIMARY KEY,
  correct_days TEXT NOT NULL DEFAULT '[]',
  got_it_count INTEGER NOT NULL DEFAULT 0,
  shaky_count INTEGER NOT NULL DEFAULT 0,
  missed_count INTEGER NOT NULL DEFAULT 0,
  read_taps INTEGER NOT NULL DEFAULT 0,
  listen_replays INTEGER NOT NULL DEFAULT 0,
  last_rating TEXT,
  last_seen_at TEXT,
  updated_at TEXT NOT NULL
);
