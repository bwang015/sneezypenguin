-- Expand word_flags.gap_type from 3 values to 6 kindergarten-friendly categories.
-- SQLite cannot ALTER a CHECK constraint, so this rebuilds the table.
-- Existing decoding, vocab, and unknown rows are copied unchanged.
-- No other table references word_flags, so DROP TABLE is safe with foreign keys ON.
-- Cloudflare D1 wraps migration files itself, so this file has no extra transaction statements.
-- Public labels only. Do not insert private track labels here.

PRAGMA foreign_keys = ON;

CREATE TABLE word_flags_new (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  page_num INTEGER NOT NULL,
  word_index INTEGER NOT NULL,
  word TEXT NOT NULL,
  sentence_context TEXT NOT NULL,
  gap_type TEXT NOT NULL CHECK (gap_type IN ('reminder', 'decoding', 'guessed', 'sight_word', 'vocab', 'unknown')),
  state TEXT NOT NULL CHECK (state IN ('needs_work', 'undone')),
  flagged_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, book_id, page_num, word_index),
  FOREIGN KEY (session_id) REFERENCES read_sessions(id),
  FOREIGN KEY (book_id) REFERENCES books(id)
);

INSERT INTO word_flags_new (
  id,
  session_id,
  book_id,
  page_num,
  word_index,
  word,
  sentence_context,
  gap_type,
  state,
  flagged_by,
  created_at,
  updated_at
)
SELECT
  id,
  session_id,
  book_id,
  page_num,
  word_index,
  word,
  sentence_context,
  gap_type,
  state,
  flagged_by,
  created_at,
  updated_at
FROM word_flags;

DROP TABLE word_flags;

ALTER TABLE word_flags_new RENAME TO word_flags;

-- word_flags has no named CREATE INDEX statements. PRIMARY KEY and
-- UNIQUE (session_id, book_id, page_num, word_index) recreate the two
-- unique autoindexes when the rebuilt table is created.
