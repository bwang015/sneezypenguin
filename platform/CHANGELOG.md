# Changelog

## 2026-12-20 (Full Screen reading mode)

- Added a Full Screen toggle to the shared book view, with an icon, visible label, and `aria-pressed`. Reader view, Admin reading mode, and View as… preview all use the same control.
- Full Screen uses a CSS full-viewport overlay sized to the iPad and desktop viewport, including safe-area padding. Site header, preview banner, and outer card chrome hide so the picture-book spread can fill the screen. Desktop browsers may also enter native fullscreen when that API works.
- Page turns, arrow keys, swipe, and tap-to-flag keep working in Full Screen. Escape, Exit Full Screen, returning to the shelf, and closing the book all leave Full Screen cleanly.
- Webhook signatures now use `X-SP-Signature: t=<unix_seconds>,v1=<hex>`, with the timestamp in Unix seconds. The signed payload is still `timestamp + "." + raw JSON body`.
- Automated tests cover the Full Screen toggle, page-turn persistence, Escape and unmount exit, reading interactions, and the new webhook signature format.

## 2026-12-20 (Reader tap-to-flag)

- Reader view and Admin View as… preview can tap a word once to mark Needs work and tap again to undo. Flagged words keep the dashed border, underline, pencil mark, Needs work label, and aria-pressed state.
- `GET /api/books/:id` now returns the open reading session and its word flags. `POST /api/books/:id/flags` lets Reader or Admin toggle a mark, reusing or creating that open session and filling sentence context on the server.
- After Admin submits a session, a later Reader tap starts a new open session and leaves the submitted session unchanged. Submit, mood, voice memo, word-bank, level, and image upload stay Admin-only.
- The book view no longer shows an Open PDF link. Optional PDF URLs can still be stored.
- Automated tests cover Reader flag toggles, CSRF Origin checks, draft-book blocking, Admin visibility of Reader flags, and the book-view renderer.

## 2026-12-20 (Phase 2b)

- Added private R2 storage for page illustrations, bound as `MEDIA` to bucket `sneezypenguin-media`.
- Added D1 migration `0004_page_media.sql` so each page can record `image_key`, `image_content_type`, and `image_updated_at`.
- Admin can upload, replace, or remove a page illustration (WebP, PNG, or JPEG, 5 MB max). The reader loads those pictures through an auth-gated image URL.
- Illustrated pages now open as a landscape picture-book spread, with the artwork above large Andika words. Text-only pages stay centered with no empty frame.
- Reader, Admin reading mode, and View as… preview share the same spread, page counter, and left/right page turns, including arrow keys.
- Admin-supplied PDF and illustration links must use `https://`.
- Automated tests cover the new migration, uploads, gated image reads, URL checks, and the rewritten book payload.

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
