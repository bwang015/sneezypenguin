-- Phase 1–4 schema for the reading platform.
-- Public labels only. Private labels belong in track_admin_meta and are seeded outside git.

PRAGMA foreign_keys = ON;

CREATE TABLE tracks (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  public_label TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('phonics', 'sight_word')),
  difficulty_level INTEGER NOT NULL DEFAULT 1,
  active_patterns TEXT NOT NULL DEFAULT '[]',
  last_generated_local_date TEXT,
  generation_paused INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE track_admin_meta (
  track_id TEXT PRIMARY KEY,
  private_label TEXT,
  notes TEXT,
  FOREIGN KEY (track_id) REFERENCES tracks(id)
);

CREATE TABLE word_bank (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  word TEXT NOT NULL,
  pattern TEXT,
  status TEXT NOT NULL CHECK (status IN ('new', 'practicing', 'mastered')),
  exposures INTEGER NOT NULL DEFAULT 0,
  miss_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE (track_id, word),
  FOREIGN KEY (track_id) REFERENCES tracks(id)
);

CREATE TABLE books (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  level_snapshot INTEGER,
  pdf_drive_url TEXT,
  pdf_drive_file_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  source TEXT NOT NULL CHECK (source IN ('manual', 'auto')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (track_id, number),
  FOREIGN KEY (track_id) REFERENCES tracks(id)
);

CREATE TABLE book_pages (
  book_id TEXT NOT NULL,
  page_num INTEGER NOT NULL,
  image_url TEXT,
  text TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (book_id, page_num),
  FOREIGN KEY (book_id) REFERENCES books(id)
);

CREATE TABLE page_tokens (
  book_id TEXT NOT NULL,
  page_num INTEGER NOT NULL,
  word_index INTEGER NOT NULL,
  token TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('word', 'punct')),
  sentence_index INTEGER NOT NULL,
  sentence_text TEXT NOT NULL,
  is_sight_target INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (book_id, page_num, word_index),
  FOREIGN KEY (book_id, page_num) REFERENCES book_pages(book_id, page_num)
);

CREATE TABLE read_sessions (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'submitted')),
  rubric_json TEXT,
  notes TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  submitted_by TEXT,
  FOREIGN KEY (book_id) REFERENCES books(id),
  FOREIGN KEY (track_id) REFERENCES tracks(id)
);

CREATE UNIQUE INDEX one_submitted_session_per_book
  ON read_sessions(book_id)
  WHERE status = 'submitted';

CREATE TABLE word_flags (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  page_num INTEGER NOT NULL,
  word_index INTEGER NOT NULL,
  word TEXT NOT NULL,
  sentence_context TEXT NOT NULL,
  gap_type TEXT NOT NULL CHECK (gap_type IN ('decoding', 'vocab', 'unknown')),
  state TEXT NOT NULL CHECK (state IN ('needs_work', 'undone')),
  flagged_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, book_id, page_num, word_index),
  FOREIGN KEY (session_id) REFERENCES read_sessions(id),
  FOREIGN KEY (book_id) REFERENCES books(id)
);

CREATE TABLE generation_runs (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  local_date TEXT NOT NULL,
  "trigger" TEXT NOT NULL CHECK ("trigger" IN ('cron', 'admin')),
  decision TEXT NOT NULL CHECK (decision IN (
    'started',
    'generated',
    'skipped_no_feedback',
    'skipped_daily_cap',
    'skipped_paused',
    'failed'
  )),
  gate_book_id TEXT,
  result_book_id TEXT,
  detail TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  FOREIGN KEY (track_id) REFERENCES tracks(id)
);

CREATE UNIQUE INDEX one_auto_book_per_track_per_day
  ON generation_runs(track_id, local_date)
  WHERE decision IN ('started', 'generated');

CREATE TABLE admin_audit (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE admin_login_attempts (
  ip_hash TEXT NOT NULL,
  attempted_at TEXT NOT NULL
);

CREATE INDEX idx_login_attempts_ip_time
  ON admin_login_attempts(ip_hash, attempted_at);

CREATE INDEX idx_books_track_status
  ON books(track_id, status);

CREATE INDEX idx_word_bank_track
  ON word_bank(track_id);

CREATE INDEX idx_sessions_book
  ON read_sessions(book_id, status);
