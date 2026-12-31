-- Capy Sight Words progress sync and demotion logs for Capy and Wandering Panda.
-- Idempotent: safe to apply more than once. Public labels only.
-- Does not alter existing wp_progress columns.

CREATE TABLE IF NOT EXISTS capy_progress (
  word TEXT PRIMARY KEY,
  box INTEGER NOT NULL DEFAULT 0,
  correct_days TEXT NOT NULL DEFAULT '[]',
  reset_days TEXT NOT NULL DEFAULT '[]',
  demoted_on TEXT NOT NULL DEFAULT '[]',
  removed_days TEXT NOT NULL DEFAULT '[]',
  got_it_count INTEGER NOT NULL DEFAULT 0,
  try_again_count INTEGER NOT NULL DEFAULT 0,
  hint_count INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS capy_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  unlocked_count INTEGER NOT NULL DEFAULT 5,
  stars INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS capy_demotions (
  word TEXT NOT NULL,
  demoted_on TEXT NOT NULL,
  previous_level INTEGER NOT NULL,
  new_level INTEGER NOT NULL,
  game TEXT NOT NULL DEFAULT 'capy',
  created_at TEXT NOT NULL,
  PRIMARY KEY (word, demoted_on)
);

CREATE TABLE IF NOT EXISTS wp_demotions (
  hanzi TEXT NOT NULL,
  demoted_on TEXT NOT NULL,
  removed_day TEXT,
  previous_level INTEGER NOT NULL,
  new_level INTEGER NOT NULL,
  game TEXT NOT NULL DEFAULT 'wandering-panda',
  created_at TEXT NOT NULL,
  PRIMARY KEY (hanzi, demoted_on)
);
