## 2027-01-01 — Capy Trivia weekly refresh

- Capy Trivia now has 7 topics with 10 questions each (70 in all), so the questions feel fresh this week: Plants & Trees, Everyday Inventions, Bugs, Rocks & Fossils, Things That Go, Seasons, and On the Farm. Last week's 14 topics (Animals, Dinosaurs, Art, Long Ago, Places, Science, Numbers, Clothes, My Body, Space, Weather, Music, Food, and Ocean) are no longer on the topic list. A few easy review questions from last week still appear where they fit, such as a cow saying "Moo" and bees making honey.
- A round is still 5 short questions on one topic, with two answers, a picture, and speaker buttons that read only when tapped. 3 or more right still earns one star. The level bar now goes up to 7, one step per starred round.
- Older saves and `CAPY-` save codes still load. The storage key is still `capy-math-adventure-v1`. Saves keep a trivia level number, not topic names, so an old topic id cannot crash the game. A trivia level above 7 is kept at Level 7. Stars, prizes, and the other paths stay as they were. Sign-in sync still copies Sight Words and stars, not trivia topic names. There is still no reset button.

## 2026-12-30 — Sight Words v3

- Sight Words sync now uploads progress in chunks of at most 200 words, including the full sign-in push and later dirty-word pushes. Chunks go one after another, each with the same 10-second timeout. Unlocked count and stars ride with every chunk. A word is cleared from the retry list only after that chunk succeeds and only if it was not changed again during the upload. If a chunk fails, later words stay queued. The sync pill says Synced only after every chunk succeeds.
- Sight Words now uses a 3-day Leitner rule. The card front is the word only. **Peek** and **Hear Word** are hints. A cold **Got it** counts once per local calendar day. Three separate days master a word and unlock the next one. Day progress is shown with shapes and text, such as `■ □ □  1/3 days`.
- A cold **Try again** on a mastered word drops it to 2/3 days and shows **Needs review**. The demotion day cannot also re-master the word. Unlocked count never goes down. Try again still says the word and brings it back 1 or 2 cards later.
- Older Sight Words saves migrate in place: mastered words stay mastered, and Got it totals, stars, unlocked count, and the missed list are kept. There is still no reset button.
- A **Sign in to sync** pill can copy progress across devices. The first time Sight Words opens while signed out, a one-time **Sign in to save progress** prompt offers **Not now**. The game still works offline. The token lasts 30 days, matching the reading-platform session max-age. The passphrase is never stored.

## 2026-12-25 — Dynamic Sight Words

- Sight Words still starts from the same 50-word list. On load, the game reads a saved copy of the online list first, then asks `https://read.sneezypenguin.com/api/capy/sight-words` with a 3-second timeout.
- High-priority online words move to the front. Hidden words, including built-in ones, leave the deck. Extra words with no priority are added at the end. If the online list cannot be loaded, the game uses the saved copy, then the built-in 50 words.
- Stars and word mastery stay keyed by the word itself, so a list update does not wipe them. The Unlocked / Mastered counts use the current deck length. There is still no reset button.
- Tests cover merging, hidden built-in words, priority order, cache fallback, and keeping mastery after the list changes.

## 2026-12-20 — Sight Words flashcards
- New **Sight Words** tile on the Capy map, next to Word Pond. It uses the same cards, thick borders, and labels as the other paths.
- 50 sight words in a fixed order. The deck starts with the first 5 words (`with, said, was, of, are`). Three **✓ Got it** answers in a row mark a word **★ Mastered** and unlock the next word, up to all 50. A **New word unlocked!** banner names the new word.
- Each card is one giant word. Tap the card or **🔊 Hear Word** to hear it, with a bounce, sparkle, and chime. **✓ Got it** has a thick solid border and a check mark. **✗ Try again** has a dashed border and an X. Prev, Next, swipe, and arrow keys still move between cards. Map goes back.
- **✗ Try again** sets that word's streak back to 0, says the word, and brings it back 1 or 2 cards later. The next card prefers words still being learned and recently missed, does not repeat the same word twice in a row unless it is the only one left, and mixes mastered words back in now and then.
- Stars go into the usual Capy total: 1 star every 3 Got it answers, plus 1 bonus star when a word is mastered. Unlocked count, streaks, mastery, missed words, and Got it total save with the usual progress on this device. Older saves still load and start Sight Words with 5 words. Save codes stay version 4 and still load; a code does not pack Sight Words, so loading a code keeps this device's Sight Words progress. There is no reset button.
- The progress pill always shows both numbers in words: Unlocked X / 50 and Mastered Y / 50. The current card shows streak stars or a Mastered badge, not color alone.

## 2026-12-04 — Read-aloud fix for iPhone and iPad

- Fixed: the read-aloud voice was silent on iPhone and iPad (Safari). Safari only allows a web page to speak after something was spoken straight from a tap, and the game was speaking from timers and screen changes, and cancelling and speaking again too quickly.
- The first tap anywhere now says a short "Hi!" from inside the tap, which unlocks the voice for the rest of the visit. It is skipped on Capy Trivia, which still speaks only when a speaker button is tapped.
- Safer speaking: it only stops the current line when something is actually being said, waits a moment before the next line, keeps the current line referenced until it finishes, and wakes the voice before each line. It never picks a voice or language. The waiting-for-the-voice timeouts in Word Pond are unchanged.
- If a line that starts by itself (the question in Shape Garden and Capy Measures, or the word in Word Pond) has not started after about 1.5 seconds, the 🔊 button turns into a bigger button that says "Tap to hear" and gently pulses, and a short note says to check that the ring/silent switch is on ring and the volume is up. It is labeled with words and a thick border, not color alone, and the pulse stops for people who ask their device for less motion.
- Every question screen already had a 🔊 button; it now works the same way everywhere (Shape Garden, Capy Measures, all older math paths, Word Pond). No saves, save codes, levels, prizes or stars changed.
- Tests: a browser test that imitates Safari's rules (speech ignored until a tap has spoken, and ignored right after a cancel) fails on the old build and passes now for Shape Garden, Capy Measures, Word Pond, replay, Trivia, and the "no sound at all" case; the older automatic checks still pass. This has not yet been tried on a real iPhone or iPad.

## 2026-12-04 — Capy Trivia

- New map tile, 💡 Capy Trivia, sitting right after Capy Measures. It uses the same card look: emoji, title, a short line about the game, and a level bar. It says "New path!" until someone opens it.
- A round is 5 short questions on one topic, and every question has exactly two answers. There are 14 topics, with 10 questions each (140 in all): Animals, Dinosaurs, Art, Long Ago, Places, Science, Numbers, Clothes, My Body, Space, Weather, Music, Food, and Ocean. Two rounds of the same topic in a row use different questions when the topic has enough left.
- Each question shows a big emoji. A speaker button reads only the question, and each answer has its own speaker button that reads only that answer. Nothing is spoken until a button is tapped. The buttons are big enough to tap.
- 3 or more right out of 5 adds one star to the same star count that unlocks Dress Up. Right and wrong are shown with a ✓ or ✗ and words ("Yes! That's right." / "Not this one."), not by color alone. The level goes up one step for each starred round, up to 14. The round that reaches the top masters the path; after that, rounds are just for fun and do not add stars.
- The round length and the number needed for a star are the two numbers `TRIVIA_ROUND` and `TRIVIA_STAR_AT` at the top of the trivia list, so they are easy to change later. New questions are added by appending to a topic, and new topics by appending to the topic list.
- Older saves still load. A save that has no trivia yet starts Capy Trivia at Level 1 and keeps its stars, levels, prizes, and Word Pond words. Save codes are now version 4, and version 1, 2, and 3 codes still load. The storage key is still `capy-math-adventure-v1`, and codes still start with `CAPY-`. Changing the trivia level on the Grown-ups screen does not add or remove stars. Trivia does not get the Shape Garden / Capy Measures head start.

## 2026-12-03 — Shape Garden and Capy Measures (50 small levels each)
- Two new paths, each with 50 small levels. Each level adds one new skill and mixes in a little review, so a level up comes often. The first 10 levels are a quick kindergarten warm-up, and the last levels reach early 3rd-grade ideas.
  - 🌱 Shape Garden (geometry, patterns, number rules, fractions): name and sort 2D and 3D shapes; sides, corners and faces; patterns (AB, AAB, ABC, growing); number patterns and "what is the rule?"; equal parts, halves and fourths; shape riddles; composing shapes; lines of symmetry; quadrilaterals and square corners; thirds, sixths and eighths; fraction notation; comparing fractions with pictures (<, =, >); equivalent fractions with bars.
  - 📏 Capy Measures (measurement, time, money, data): longer / shorter, balances and non-standard units; picture graphs and tally marks; clocks to the hour, half hour, 5 minutes, then 1 minute; coins (penny to quarter), dollars and change; inches and centimeters with a ruler; estimating; bar graphs and two-step graph questions; pictographs where one picture stands for 2; line plots; elapsed time; perimeter and area by counting squares; labeled rectangles.
- Faster level-ups on the new paths: 3 first-try answers in a row, or 4 of the last 5. Each level up gets a small celebration ("🎉 Level up! Level 21 of 50"), and every path card shows "Level N of 50" with a progress bar. After 3 missed questions in a row a new path quietly moves down one level. Stars and prizes are never taken away.
- 20 path prizes, one every 5 levels in each new path, won by reaching that level (not by stars). The star ladder and every existing unlock are unchanged. The map shows prizes won and the next mystery prize.
- Head start: a player whose older math paths are at Level 4 or higher starts the new paths at Level 20 and gets the prizes for levels 5–20. Everyone else starts at Level 1.
- Grown-ups (press and hold): a level picker for every path (new paths 1–50, older paths 1–6). Changing a level never removes stars or prizes.
- Picture hints show the steps without stating the answer: jump labels on number patterns, dots in squares for area and on edges for perimeter, one-hour hop chips on clocks, number keys under pictographs, and a square-corner tester. The higher levels need no multiplication or fraction lessons first.
- Everything is drawn in code (SVG) and questions are read aloud. No question or answer depends on color: fractions use a striped pattern, and shapes, sizes, labels, ✓ / ✗ and dashed borders carry the meaning.
- Save compatibility: save code version 3. It still reads version 1 and 2 codes, and the local save key is unchanged. Version-2 levels 1–6 in the new paths map to levels 1, 6, 11, 16, 21, 26. Older copies of the game reject version-3 codes instead of misreading them.
- Tests: every level of both new paths (answer among the choices, no duplicates, difficulty rising level by level, pictures match the answers), save-format tests (v1, v2, v3 codes and old local saves), a seeded old-vs-new comparison of the 7 older question generators, and browser tests (level ups, step-down, head start, picker, migration from the real older builds, every skill at 390 px and 834 px with tap targets of at least 56 px).

### Levels and MAP Growth math (approx., NWEA national norms)
These ranges are a rough guide for Shape Garden and Capy Measures, based on typical NWEA MAP Growth math RIT scores, not a test result for any one player.
- Levels 1–10 ≈ RIT 150–159 (fall / mid kindergarten)
- Levels 11–20 ≈ RIT 160–169 (end of kindergarten / start of 1st grade)
- Levels 21–30 ≈ RIT 170–179 (mid-to-late 1st grade)
- Levels 31–40 ≈ RIT 180–189 (mid 2nd grade)
- Levels 41–50 ≈ RIT 190–199 (late 2nd grade into 3rd grade)
- Rule of thumb: level ≈ RIT − 150 (so Level 20 is about 170, Level 50 is about 200).
- A new player on a fresh device starts at Level 1. A head start to Level 20 is given only when an older math path on that device is already at Level 4 or higher.

## 2026-11-30
- Removed personal names for public sharing.

## 2026-11-18 — Batch 2 (commit 876dc57a8fb24d3cb44306fc24b95b0033f75e58)
- Rebrand: "Capy's Learning Adventure" — math and reading games for little learners (URL unchanged).
- Save code: press-and-hold Grown-ups button; "Get my code" / "Enter a code" (CAPY-… base32 with checksum + version), preview and confirm before overwrite; bad codes rejected.
- Marina the Mermaid: second friend unlocks at 160 stars; 8 free hair colors (text-labeled); reward ladder to 500 stars (every 10 stars 170–240, every 15–20 stars 250–500; big milestones: seahorse pet 200, ocean map 250, dolphin 300, coral castle 400, Mermaid Queen crown + trophy 500). Next-prize preview on the map. Shared, never-decreasing star count.
- Word Pond (reading): Capy says a word, tap it from 4 look-alike choices (Andika font embedded, OFL); spaced repetition weighted to shaky words; grown-up solid/shaky word view.
- Anti-spam: only the first tap counts toward a star; answers briefly disabled when each question appears.
- Note: the build script expects build/andika-bold-latin.woff (not committed, binary).

## 2026-11-17 — Batch update (commit 71875fb)
- Pond Picnic: guided "Split it" steps (add tens, add ones, put together) with ten-boat visuals; levels reworked (L1 within 10, L2 within 20, L3 tens+tens, L4 2-digit no-carry guided, L5 fading help, L6 with carrying); all sums ≤ 99.
- Ten Boats: hundreds removed; added reverse decomposition ("How many tens in 49?", "49 = ? + ?"); tens-place digit questions only at L6 with visual.
- Bigger Capy: capped at 99; look-alike (47 vs 74), same-tens, and close pairs; "tap the biggest" at L5–6; spoken prompt no longer reveals the answer; hints no longer name the bigger number.
- All paths: stars only for a correct first try.
- Dress Up replaces Hats: Face, Neck, Hold slots with 11 new items unlocking at 60–150 stars.

## 2026-11-17 — Mastery (commit 38ebcc5)
- Initial GitHub Pages publish. A path is mastered after 3 in a row at level 6; mastered paths keep serving questions but no longer award stars.
