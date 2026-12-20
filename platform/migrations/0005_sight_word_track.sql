-- Phase 3: Sight-Word Track seed and Word Boom stars.
-- Public labels only. Do not insert private track labels here.

PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO tracks (
  id,
  slug,
  public_label,
  mode,
  difficulty_level,
  active_patterns,
  last_generated_local_date,
  generation_paused,
  created_at,
  updated_at
) VALUES (
  'track-sight-word',
  'sight-word',
  'Sight-Word Track',
  'sight_word',
  1,
  '["pre-primer"]',
  NULL,
  0,
  datetime('now'),
  datetime('now')
);

CREATE TABLE sight_word_stars (
  book_id TEXT NOT NULL,
  page_num INTEGER NOT NULL,
  word_index INTEGER NOT NULL,
  popped_at TEXT NOT NULL,
  PRIMARY KEY (book_id, page_num, word_index),
  FOREIGN KEY (book_id, page_num, word_index)
    REFERENCES page_tokens(book_id, page_num, word_index)
    ON DELETE CASCADE
);

CREATE INDEX idx_sight_word_stars_book
  ON sight_word_stars(book_id, page_num, word_index);
