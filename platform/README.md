# Reading platform (Phase 3)

Private reading shelf for `https://read.sneezypenguin.com/`. This folder is a Cloudflare Worker with static assets, a D1 database, and a private R2 bucket for page illustrations. It is **not** published by GitHub Pages.

Public git uses only generic labels: **Phonics Track**, **Sight-Word Track**, **Reader**, and **Admin**. Private track labels belong in D1 `track_admin_meta` and must be seeded outside this repo.

Boyang authorized Cloudflare Workers + D1 for this platform (an exception to the repo rule about staying self-contained).

## What Phase 2b includes

- Tokenized reader for published Phonics Track books, shown as a landscape picture-book spread
- Full Screen reading mode for Reader, Admin reading view, and View as… preview
- Page illustrations stored privately in R2, with Admin upload/replace/remove and an auth-gated image read
- Reader and Admin **View as…** preview: tap a word to flag Needs work, tap again to undo
- Admin reading mode: tap a word to flag Needs work, tap again to undo, set a gap type, and review sentence context
- Admin **View as…** preview of the Reader shelf, with a labeled banner and Back to Admin
- Session feedback: mood taps (`happy`, `okay`, `wiped`) and voice-memo transcripts
- Manual book publishing through `POST /api/admin/books`
- Word-bank controls on Admin. Track difficulty, pause, and private labels stay on `/api/admin/tracks/...`
- Signed webhook on feedback submit, with idempotency and the Los Angeles daily cap
- Auth-gated `/reader.js` and `/admin.js`, batched page writes, and a Content-Security-Policy header
- `https://` checks on Admin-supplied PDF and illustration URLs

## What Phase 3 includes

- Public Sight-Word Track seeded as `track-sight-word`
- Word Boom reading: tap a sight-word target to earn a star, with sound, animation, and a Star Unlock banner
- `POST /api/books/:id/boom` persistence for Reader and Admin
- Optional `sight_targets` when publishing a book through the API
- Reader, Admin, and View as… preview stay on the Phonics Track. The Sight-Word Track tab and Track Switcher are hidden in the UI. D1 tables, migration `0005_sight_word_track.sql`, and Sight-Word Track APIs remain.

## Prerequisites

- Node.js 22+
- A Cloudflare account that already has D1 database `sneezypenguin-db` (`f63c4d1e-730b-49e0-9e46-93f92009cece`)
- An R2 bucket named `sneezypenguin-media` (create it once before deploy)
- Wrangler logged in (`npx wrangler login`) **or** `CLOUDFLARE_API_TOKEN` set in the environment (never commit the token)

From this folder:

```bash
npm install
```

## Hash a passphrase

Do this on a trusted machine. The command prints a `pbkdf2_sha256$...` string. Do not put the raw passphrase in git.

```bash
npm run hash-passphrase -- "the-passphrase-here"
```

## Set Worker secrets

These commands prompt for the value. They deploy a new Worker version.

```bash
npx wrangler secret put READER_PASSPHRASE_HASH
npx wrangler secret put ADMIN_PASSPHRASE_HASH
npx wrangler secret put SESSION_SECRET
npx wrangler secret put BOOK_GEN_WEBHOOK_URL
npx wrangler secret put BOOK_GEN_WEBHOOK_SECRET
```

`SESSION_SECRET` should be a long random string. Changing `SESSION_VERSION` in `wrangler.jsonc` signs everyone out.

`BOOK_GEN_WEBHOOK_URL` and `BOOK_GEN_WEBHOOK_SECRET` are optional. If either is unset, feedback still submits and the API returns `{ webhook: { status: "skipped_unconfigured" } }`. When both are set, submit sends an HMAC-SHA256 signed `POST` with headers `X-SP-Signature: t=<unix_seconds>,v1=<hex>`, `X-SP-Timestamp` (Unix seconds), and `X-SP-Idempotency-Key`. The signed payload is `timestamp + "." + raw JSON body`.

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` and fill in the secrets. `.dev.vars` is gitignored.

## Create the R2 media bucket

Page illustrations stay private in R2. Create the bucket once:

```bash
npx wrangler r2 bucket create sneezypenguin-media
```

`wrangler.jsonc` binds that bucket as `MEDIA`. If the binding is missing, image upload and read APIs return `503` instead of crashing.

## Apply D1 migrations

Local database (for `wrangler dev`):

```bash
npx wrangler d1 migrations apply sneezypenguin-db --local
```

Remote database (production). This writes to the live D1 database:

```bash
npx wrangler d1 migrations apply sneezypenguin-db --remote
```

Phase 2 adds `migrations/0003_phase2_feedback.sql` (`mood_taps`, `voice_memos`, webhook idempotency columns, and `webhook_deliveries`). Phase 2b adds `migrations/0004_page_media.sql` (`image_key`, `image_content_type`, and `image_updated_at` on `book_pages`). Phase 3 adds `migrations/0005_sight_word_track.sql` (Sight-Word Track seed and `sight_word_stars`). Migration `0006_expand_gap_types.sql` rebuilds `word_flags` so `gap_type` accepts `reminder`, `decoding`, `guessed`, `sight_word`, `vocab`, and `unknown`. Migration `0007_capy_and_wandering_panda.sql` adds `capy_sight_words`, `wp_words`, and `wp_progress`. Migration `0008_capy_progress.sql` adds `capy_progress`, `capy_state`, `capy_demotions`, and `wp_demotions`. Apply every pending migration before using the matching APIs.

Optional: seed private admin labels **outside git**, for example:

```bash
npx wrangler d1 execute sneezypenguin-db --remote --command "INSERT OR REPLACE INTO track_admin_meta (track_id, private_label, notes) VALUES ('track-phonics', 'private-label-here', NULL);"
```

Use a private label only in that remote command, never in a committed file.

## Local preview

```bash
npx wrangler d1 migrations apply sneezypenguin-db --local
npx wrangler dev --local --ip 127.0.0.1 --port 8787
```

Open `http://127.0.0.1:8787/`. Production cookies use the `__Host-` prefix and `Secure`, so a browser may not store the session on plain HTTP. API checks can still send the `Cookie` header. Prefer HTTPS when testing sign-in in a browser.

## Tests

```bash
npm test
```

## Deploy

Confirm migrations and secrets first, then:

```bash
npx wrangler deploy
```

The Worker is named `sneezypenguin-reader` and is bound to custom domain `read.sneezypenguin.com`. DNS for that hostname must be on the Cloudflare zone.

## Auth notes

- Passphrases are checked with PBKDF2-SHA256 hashes in Worker secrets
- Session cookie: `__Host-sp_session` (`HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`) with sliding refresh
- Login is rate-limited per HMAC-hashed IP
- `POST`/`PUT`/`PATCH`/`DELETE` require a matching `Origin` header
- Pages and API responses send `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`
- HTML responses also send a Content-Security-Policy that allows this origin, Google Fonts, and Cloudflare Web Analytics
- `/reader.js` and `/book-view.js` require a Reader or Admin session. `/admin.js` requires Admin.
- `PUT`/`DELETE /api/admin/books/:bookId/pages/:pageNum/image` require Admin. Uploads accept WebP, PNG, or JPEG up to 5 MB.
- `GET /api/books/:bookId/pages/:pageNum/image` requires a Reader or Admin session and streams the private R2 object.
- `GET /api/capy/sight-words` and `GET /api/wp/deck` are public reads for `https://sneezypenguin.com`. `POST /api/wp/auth` and `POST /api/capy/auth` return a bearer token that lasts 30 days (`SESSION_MAX_AGE` is 2592000 seconds, the same max-age as the session cookie). `GET`/`POST /api/wp/progress` and `GET`/`POST /api/capy/progress` accept that token or a session cookie. Progress POST bodies over 256 KB are rejected with HTTP 413.
- Admin Capy sight-word and Wandering Panda word writes stay on `/api/admin/...` and still need an Admin session plus the reading-platform Origin.
- `GET /api/books/:id` returns the open reading session, its word flags, track metadata, sight-target marks, and Word Boom stars. `POST /api/books/:id/flags` lets Reader or Admin toggle a word mark on that open session. `POST /api/books/:id/boom` lets Reader or Admin pop a sight-word target.
