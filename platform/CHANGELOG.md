# Changelog

## 2026-12-30

- `POST /api/capy/progress` and `POST /api/wp/progress` now reject bodies over 256 KB (262144 bytes) with HTTP 413 and a JSON error, before JSON parsing. The limit is checked from `Content-Length` when that header is present, and again while the body is read so a missing or incorrect length cannot skip the cap. The 413 response still includes CORS headers.
- Repeated Capy and Wandering Panda progress syncs no longer insert demotion log rows that are already stored, and unchanged progress rows are left as they are. A stale device still cannot undo a demotion, and counters still merge.
- Added D1 migration `0008_capy_progress.sql` with `capy_progress`, `capy_state`, `capy_demotions`, and `wp_demotions`. Existing `wp_progress` columns are unchanged. The migration is safe to apply more than once.
- Capy can sign in with a Reader or Admin passphrase at `POST /api/capy/auth` and receive a bearer token that lasts 30 days, the same max-age as `/api/wp/auth` and the session cookie. `GET`/`POST /api/capy/progress` merge word rows so two devices do not clobber each other. Box is replayed from correct days, resets, and demotions so a stale device cannot undo a demotion.
- Wandering Panda progress merge now honors demotion records. A removed correct day stays removed unless a later correct day is added. Admin summaries for Capy and Wandering Panda include a `slipped` list.
- CORS for `https://sneezypenguin.com` covers the new `/api/capy/auth` and `/api/capy/progress` routes. Automated tests cover migration shape, auth, merge, validation, batching, summaries, and CORS.

## 2026-12-26

- `POST /api/wp/progress` now merges each incoming word in memory, then writes the upserts with `DB.batch`, in chunks of 50 statements. Auth, CORS, validation, and the `{ ok, merged, progress }` response are unchanged. A typical save finishes in one D1 round trip instead of one write per word.

## 2026-12-25

- Added D1 migration `0007_capy_and_wandering_panda.sql` with `capy_sight_words`, `wp_words`, and `wp_progress`. The migration is safe to apply more than once.
- Public CORS routes for `https://sneezypenguin.com`: `GET /api/capy/sight-words`, `POST /api/wp/auth`, `GET /api/wp/deck`, and `GET`/`POST /api/wp/progress`. Preflight returns 204. Error responses include the same CORS headers so a browser can read them.
- Admin can list, add, and hide Capy sight words, including built-in words, through `/api/admin/sight-words`. Those writes still need an Admin session and the reading-platform Origin.
- Wandering Panda can sign in with a Reader or Admin passphrase and receive a bearer token, then read and merge progress. Counters merge with the larger value so two devices can sync without losing counts. Distinct local dates in `correct_days` are kept.
- Admin can upsert Wandering Panda words, hide a hanzi (including a built-in word that is not in D1 yet), and read a mastery summary.
- Existing `/api/admin/*` session and Origin checks are unchanged. `wrangler.jsonc`, secrets, and D1/R2 bindings are unchanged.
- Automated tests cover the new migration, CORS, Capy sight-word APIs, Wandering Panda auth/progress, and Admin summary.

## 2026-12-21

- Static files such as `/styles.css`, `/login.js`, `/admin.js`, `/reader.js`, and `/book-view.js` now send a `Content-Type` header when the asset store leaves it blank. Browsers can apply CSS and run JavaScript again on `/login` and `/admin`.
- Those asset responses keep `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, nofollow`, and `Cache-Control: no-store`. Missing files keep their error status and are not labeled as CSS or JavaScript.
- Automated tests cover public and auth-gated scripts when `ASSETS.fetch` returns `200` with no `Content-Type`.

## 2026-12-20 (Gap types and Admin cards)

- Expanded `word_flags.gap_type` from 3 values to 6: `reminder`, `decoding`, `guessed`, `sight_word`, `vocab`, and `unknown`. D1 migration `0006_expand_gap_types.sql` rebuilds the table, copies every existing row, and keeps the primary key, unique constraint, and foreign keys.
- New flags still default to `unknown` when `gap_type` is omitted. Flag create and update APIs accept all 6 values and reject any other value with 400. Session submit webhook payloads include each flag's `gap_type`.
- Admin reading mode now shows a labeled gap-type list: Unknown, Needed a reminder, Sounding out, Guessed / swapped, Sight word, and Vocab / meaning. Existing decoding, vocab, and unknown flags keep the matching choice selected.
- Removed the Track settings, Publish a book, and Daily gate cards from `/admin`. The Books card now sits at the top, right under View as…. `POST /api/admin/books`, `/api/admin/tracks/...`, and the daily gate API still work.
- Automated tests cover the migration rebuild, all 6 gap types, webhook payloads, Admin labels, the removed cards, and the Books card order.

## 2026-12-20 (Phonics Track focus)

- Hid the Sight-Word Track tab and Track Switcher on `/reader`, `/admin`, and View as… preview so those views stay on the Phonics Track.
- Reader and Admin now load Phonics Track books, settings, word bank, daily gate, and sessions by default. There is no leftover Sight-Word tab or track-switching control.
- Kept D1 migration `0005_sight_word_track.sql`, the `tracks` and `sight_word_stars` tables, and the Sight-Word Track APIs in place. No tables were dropped and no migrations were deleted.
- Phonics Track reading, tokenized words, tap-to-flag, Full Screen, illustrations, Admin book management, preview, and webhook submit still work.
- Automated tests check that the Sight-Word tab is gone from Reader and Admin HTML while Phonics Track APIs and the analytics snippet remain.

## 2026-12-20 (Phase 3 Sight-Word Track)

- Seeded the public Sight-Word Track and added D1 migration `0005_sight_word_track.sql` with a `sight_word_stars` table for Word Boom pops.
- Admin book publish now accepts optional `sight_targets` at book or page level, marks matching word tokens, and can upsert a book by id without foreign-key errors when pages are replaced.
- `GET /api/books/:id` returns track metadata, `is_sight_target` on each token, and earned stars. `POST /api/books/:id/boom` lets Reader or Admin pop a sight-word target, with CSRF checks, draft blocking for Reader, and idempotent saves.
- Reader, Admin, and View as… preview now have a one-tap Track Switcher for Phonics Track and Sight-Word Track.
- Sight-Word Track books open in Word Boom: starred target pills, a star counter, a Sound On / Sound Off toggle, a synthesized boom sound, page sparkle, and a Star Unlock banner. Full Screen still works. There is no reset button and no Open PDF link.
- Admin reading mode still flags missed words and can submit mood, voice memo, and webhook feedback on Sight-Word Track books.
- Automated tests cover the new migration, tokenization, boom API, track filtering, and Word Boom reader UI.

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
