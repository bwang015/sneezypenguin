# Changelog

## 2026-12-20 (Phase 2)

- Added the tokenized Phonics reader: published books open page by page, with illustrations, Prev/Next, and a PDF link when one is present.
- Admin reading mode can tap a word to mark Needs work, tap again to undo, set a gap type, and review each flagged word with its full sentence. Flagged words use a dashed border, underline, pencil mark, and a Needs work label.
- Admin can preview the Reader shelf with View as… without signing out. A labeled banner and Back to Admin button stay on screen during preview.
- Session feedback now records mood taps and voice-memo transcripts. Submitting feedback can fire a signed book-generation webhook, with idempotency, a one-book-per-Los-Angeles-day cap, and a pause switch.
- Added D1 migration `0003_phase2_feedback.sql` for mood taps, voice memos, and webhook tracking.
- `/reader.js` and `/admin.js` now require a signed-in session. Book pages and tokens are written in D1 batches. HTML responses send a Content-Security-Policy header.
- Automated tests cover the new reader, flags, feedback, webhook signing, auth gates, batched writes, and CSP.

## 2026-12-20

- First Phase 1 reading platform for `read.sneezypenguin.com`: Cloudflare Worker, static pages, and D1 schema.
- Unauthenticated visitors see only the login screen. Reader and Admin sign in with passphrases. There is no public reader.
- Seeded one public track labeled Phonics Track. Sight-word track and UI stay parked for a later phase.
- Admin APIs cover tracks, word bank, books with server-side page tokens, reading sessions, word flags with soft undo, daily gate check, and audit log.
- Automated tests cover auth, cookies, role isolation, CSRF, rate limiting, tokenization, flags, one submitted session per book, and the daily gate.
