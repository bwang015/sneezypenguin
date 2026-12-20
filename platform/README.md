# Reading platform (Phase 1)

Private reading shelf for `https://read.sneezypenguin.com/`. This folder is a Cloudflare Worker with static assets and a D1 database. It is **not** published by GitHub Pages.

Public git uses only generic labels: **Phonics Track**, **Reader**, and **Admin**. Private track labels belong in D1 `track_admin_meta` and must be seeded outside this repo.

Boyang authorized Cloudflare Workers + D1 for this platform (an exception to the repo rule about staying self-contained).

## What Phase 1 includes

- Login wall: unauthenticated visitors see only the sign-in screen
- Two accounts: Reader (published Phonics Track books) and Admin (full access)
- D1 schema for later phases, with the phonics track seeded
- Admin APIs for tracks, words, books, sessions, flags, daily gate, and audit
- Minimal login, reader, and admin pages

Sight-word track UI is parked for Phase 3.

## Prerequisites

- Node.js 22+
- A Cloudflare account that already has D1 database `sneezypenguin-db` (`f63c4d1e-730b-49e0-9e46-93f92009cece`)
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
```

`SESSION_SECRET` should be a long random string. Changing `SESSION_VERSION` in `wrangler.jsonc` signs everyone out.

For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` and fill in the three secrets. `.dev.vars` is gitignored.

## Apply D1 migrations

Local database (for `wrangler dev`):

```bash
npx wrangler d1 migrations apply sneezypenguin-db --local
```

Remote database (production). This writes to the live D1 database:

```bash
npx wrangler d1 migrations apply sneezypenguin-db --remote
```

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
