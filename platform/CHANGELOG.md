# Changelog

## 2026-12-20

- First Phase 1 reading platform for `read.sneezypenguin.com`: Cloudflare Worker, static pages, and D1 schema.
- Unauthenticated visitors see only the login screen. Reader and Admin sign in with passphrases. There is no public reader.
- Seeded one public track labeled Phonics Track. Sight-word track and UI stay parked for a later phase.
- Admin APIs cover tracks, word bank, books with server-side page tokens, reading sessions, word flags with soft undo, daily gate check, and audit log.
- Automated tests cover auth, cookies, role isolation, CSRF, rate limiting, tokenization, flags, one submitted session per book, and the daily gate.
