-- Phase 2b: private R2 illustration metadata on each book page.
-- Public labels only. Do not insert private track labels here.

PRAGMA foreign_keys = ON;

ALTER TABLE book_pages ADD COLUMN image_key TEXT;
ALTER TABLE book_pages ADD COLUMN image_content_type TEXT;
ALTER TABLE book_pages ADD COLUMN image_updated_at TEXT;
