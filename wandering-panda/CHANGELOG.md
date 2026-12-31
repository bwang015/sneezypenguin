# Changelog

## 2026-12-30

- Progress sync now uploads in chunks of at most 200 words, for both the full sign-in push and later dirty-word pushes. Chunks go one after another, each with the same 10-second timeout. A word leaves the retry list only after its chunk succeeds and only if it was not changed again during the upload. If a chunk fails, the rest stay queued. The badge says Synced only after every chunk succeeds.
- A **Missed** rating on a mastered word removes its most recent correct day and shows `■ ■ □  2/3 days · Needs review`. **Shaky** never demotes. A word can drop at most once per local day, and it re-masters only on a later date. Sync stores the demotion so a second device cannot put the removed day back. There is still no reset button.

## 2026-12-26

- Progress sync now sends only words changed since the last successful save, waits up to 10 seconds for the reading-platform reply, and skips an empty upload so a signed-in session stays Synced. Sign-in still uploads the full local progress. A word changed while a save is in flight stays queued for the next save.
- Added Wandering Panda v1: a map of five mainland China stops with Recognize, Read, and Listen practice in Simplified Chinese.
- Recognize cards show characters only until Peek. A cold Got it counts once per local calendar day; three separate days master a word. Shaky and Missed feed the Weak Words list.
- Read snippets are tappable. Listen clips play before the transcript, with 1.0× / 0.8× speed and a replay counter.
- Progress saves on the device and can sync through the reading-platform Wandering Panda API when signed in. The page still works offline.
- No reset button. Color is never the only cue: ratings, sync status, and map stops also use icons, labels, shapes, and solid vs dashed borders.
