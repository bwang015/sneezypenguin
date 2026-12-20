-- Phase 2: session feedback, webhook idempotency, and delivery tracking.
-- Public labels only. Do not insert private track labels here.

PRAGMA foreign_keys = ON;

CREATE TABLE mood_taps (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  mood TEXT NOT NULL CHECK (mood IN ('happy', 'okay', 'wiped')),
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES read_sessions(id)
);

CREATE TABLE voice_memos (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  audio_ref TEXT,
  mime_type TEXT,
  duration_sec REAL,
  transcript TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES read_sessions(id)
);

CREATE INDEX idx_mood_taps_session ON mood_taps(session_id, created_at);
CREATE INDEX idx_voice_memos_session ON voice_memos(session_id, created_at);

ALTER TABLE read_sessions ADD COLUMN idempotency_key TEXT;
ALTER TABLE read_sessions ADD COLUMN webhook_status TEXT;
ALTER TABLE read_sessions ADD COLUMN webhook_fired_at TEXT;

CREATE UNIQUE INDEX read_sessions_idempotency_key
  ON read_sessions(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE webhook_deliveries (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL,
  http_status INTEGER,
  detail TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES read_sessions(id)
);

CREATE UNIQUE INDEX webhook_deliveries_idempotency_key
  ON webhook_deliveries(idempotency_key);

CREATE INDEX idx_webhook_deliveries_session
  ON webhook_deliveries(session_id, created_at);
