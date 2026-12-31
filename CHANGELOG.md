# Changelog

## 2026-12-30

- Progress sync for Capy and Wandering Panda now sends at most 200 words per request, and the reading platform rejects oversized progress uploads and skips rewriting demotion rows that are already stored. See capy-math/CHANGELOG.md, wandering-panda/CHANGELOG.md, and platform/CHANGELOG.md.
- Capy Sight Words is now version 3: 3-day mastery, a Needs review drop for a missed mastered word, and optional progress sync. See capy-math/CHANGELOG.md and platform/CHANGELOG.md.
- Wandering Panda mastered words can slip one level after Missed, and that demotion syncs across devices. See wandering-panda/CHANGELOG.md.

## 2026-12-26

- Wandering Panda progress sync no longer marks a signed-in session Offline after a normal card rating. Incremental saves send only changed words, and the reading platform writes those rows in D1 batches. See wandering-panda/CHANGELOG.md and platform/CHANGELOG.md.
- Added a Wandering Panda card on the home page that opens `/wandering-panda/`. The card uses the same look as the other tiles and has no personal names. Wide screens now show three cards per row so the fifth card is not left alone. See wandering-panda/CHANGELOG.md.

## 2026-12-25

- The reading platform can store a changing Capy Sight Words list and Wandering Panda word progress in D1, with public read APIs for sneezypenguin.com. See platform/CHANGELOG.md.
- Capy's Learning Adventure Sight Words can load that list, keep a local copy for offline play, and keep stars and word mastery. See capy-math/CHANGELOG.md.

## 2026-12-22

- Vroom Count Sight Words is now version 2: a new 50-word deck starting with 3 cards, word-only fronts, Peek / Hear Word hints, and 3-day mastery. See miles-count/CHANGELOG.md.
- AGENTS.md notes the Sight Words v2 deck order and the word-only card front.

## 2026-12-21

- The reading platform now sends a `Content-Type` header on CSS and JavaScript files so `/login` and `/admin` can load styles and scripts. See platform/CHANGELOG.md.

## 2026-12-20 (Capy Sight Words)

- Capy's Learning Adventure has a new Sight Words flashcard path with 50 words, Got it / Try again, and unlocking from 5 words up to 50. See capy-math/CHANGELOG.md.

## 2026-12-20 (Gap types and Admin cards)

- The reading platform Admin flag tray now uses six kindergarten-friendly gap types. Track settings, Publish a book, and Daily gate cards are gone from `/admin`, and Books sits at the top. See platform/CHANGELOG.md.

## 2026-12-20 (Vroom Count Sight Words)

- Vroom Count has a new Sight Words flashcard road with 50 words, Got it / Try again, and unlocking from 5 words up to 50. See miles-count/CHANGELOG.md.

## 2026-12-20 (Phonics Track focus)

- The reading platform Reader and Admin pages now stay on the Phonics Track. The Sight-Word Track tab and Track Switcher are hidden. See platform/CHANGELOG.md.

## 2026-12-20 (Phase 3 Sight-Word Track)

- Phase 3 of the reading platform: Sight-Word Track, Word Boom pops, and a Track Switcher for Reader and Admin. See platform/CHANGELOG.md.

## 2026-12-20 (Full Screen reading mode)

- The reading platform book viewer now has a Full Screen reading mode for Reader, Admin, and View as… preview. See platform/CHANGELOG.md.

## 2026-12-20 (Reader tap-to-flag)

- Reader view and Admin View as… preview can tap a missed word to mark Needs work, then tap again to undo. See platform/CHANGELOG.md.

## 2026-12-20 (Phase 2b)

- Phase 2b of the reading platform: private page illustrations, a landscape picture-book reader, and Admin image upload. See platform/CHANGELOG.md.

## 2026-12-20 (later)

- Phase 2 of the reading platform: tokenized reader, Admin tap-to-flag, View as Reader preview, session feedback, and a signed book-generation webhook. See platform/CHANGELOG.md.

## 2026-12-20

- Added a generic Reader card on the home page that opens https://read.sneezypenguin.com/. The card uses the same look as the other tiles and has no personal names.
- Added the Phase 1 reading platform in `platform/` (Cloudflare Worker, static pages, and D1). See platform/CHANGELOG.md.
- Home page cards sit in a 2-by-2 grid on tablet-width screens and a row of four on wide screens.

## 2026-12-06 (later still)

- Vroom Count: the Sounds roads still leave the question to the grown-up, but after an answer they once again cheer or say try again (see miles-count/CHANGELOG.md).
- AGENTS.md: the Sounds-roads note now covers after-answer speech and the first-tap unlock.

## 2026-12-06 (later)

- Vroom Count: the four Sounds roads now have 20 small levels each, step down after 3 misses, and stay silent for the grown-up to read the "Say:" line out loud (see miles-count/CHANGELOG.md).
- AGENTS.md: Vroom Count notes updated (save-code version 3, 20-level Sounds roads, silent Sounds roads, no more `SOUND_CLIPS`).

## 2026-12-06

- Removed Number Dash (`/number-dash/`) and its home-page card, at the owner's request. Its preschool letters and numbers now live in Vroom Count.
- Updated the Vroom Count card: it now covers numbers, letters, and first sounds (audience "Preschool").
- Vroom Count gained four phonics paths and retired four number paths (see miles-count/CHANGELOG.md).
- AGENTS.md: removed the Number Dash sections, described Vroom Count's new paths, phonics content, and save-code version 2.

## 2026-12-04

- Fixed the spoken prompts in Capy's Learning Adventure on iPhone and iPad (see capy-math/CHANGELOG.md).
- Added a Testing section to AGENTS.md: a checklist for every game change and the rules for speech on iOS Safari (speech has to be unlocked from a tap), so agents don't repeat that bug.

## 2026-12-03

- Updated the workflow in AGENTS.md: contributors and their agents never push to main or merge their own PRs; Alfred reviews each PR for a clear changelog, the hard rules, and privacy, then approves and merges it, or requests changes.

## 2026-11-30

- Added AGENTS.md for AI coding agents.
- Added Number Dash, a preschool road game for numbers and letters, as a fourth home card.
- Removed personal names for public sharing.
- First version of the Sneezy Penguin home page.
- Cards for Capy's Learning Adventure, Vroom Count, and AP Chem Unit 3 Quest.
- Tap the penguin for a silent "Achoo!" sneeze animation.
- Custom domain set to sneezypenguin.com.
- Combined site for this repo: home page at the root, with live copies of Capy's Learning Adventure, Vroom Count, and AP Chem Unit 3 Quest in subfolders.
