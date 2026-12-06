## 2026-12-06 — Sounds roads (phonics), fewer number roads
- New "Sounds" group on the map with four paths, levels 1–6 each, up a level after 3 right in a row, stars for a right first tap:
  - 👂 First Sound: "Which one starts with the sound?" Tap 1 of 3 big emoji pictures. Starts with stretchy sounds (m, s), then f, n, l, then quick sounds, up to 22 sounds. Top levels use closer sounds (m/n, f/v, b/p).
  - 🎶 Rhyme Time: "What rhymes with cat?" Tap 1 of 3 pictures. 18 simple rhyme families (cat/hat, dog/frog, bug/mug…). Top levels add wrong answers that start with the same sound.
  - 🔡 Letter Sounds: "Tap the letter that makes the sound." 3 little letters; s a t first, then s a t p i n, up to all 26, with look-alike letters (b/d) and close sounds (f/v) at the top levels. Never shows c and k (or q) together.
  - 🚂 Blend Train: train cars show a short word's letters (c a t); tap the matching picture. Opens at level 3 in First Sound and Letter Sounds, and the map shows a dashed 🔒 "Opens soon" card with the progress toward it until then.
- Single sounds are never spoken by the device voice. A "Say:" line at the top of each Sounds round shows the grown-up what to say and how (for example "mmm (hold it)", "t (quick tap)"). Yaya still reads the questions and names the pictures. Every round has an empty slot for a recorded sound clip (`SOUND_CLIPS`), so recordings can be added later without a rebuild of the game logic.
- Sounds rounds are grown-up paced: a Next button after each answer instead of moving on by itself.
- Feedback does not rely on color: a right answer gets a big ✓ badge, a bounce, and a car that rolls along a road toward the 🏠 garage (next prize). A wrong answer gets a gentle wiggle and a big ✗ that fades, then the card stays marked with a dashed border and a small ✗ so he can try another. All motion is turned off when the device asks for reduced motion.
- Missed sounds and words come back more often (a short review list kept with the saved progress).
- Removed from the map: Count, Find the Number, Quick Look, and Bigger or Smaller. Their saved levels are kept, every star, outfit, Rex item, and car is kept, and the star total does not change.
- Read-aloud now uses the same iPhone/iPad-safe speech as Capy's Learning Adventure: the first tap says "Vroom!" to unlock speech, it never speaks right after cancel(), it keeps a reference to the current line, it never forces a voice, and the 🔊 button pulses with a "Tap to hear" label if a line didn't start.
- Save codes are now version 2 (they also hold the four new path levels). Old VROOM- codes still load; the new paths just start at level 1. Saved progress on the device loads as before (same storage key and format, with two optional new fields).

## 2026-11-30
- Removed personal names for public sharing.
- Title on the home screen and in the tab is now "Vroom Count".

## 2026-11-27 — Five number choices
- Count, Add, Take Away, and Find the Number show 5 numbers: the right answer and 4 other numbers nearby, all inside the allowed range. An answer at the edge (like 1) still gets five, by looking a little further.
- The number buttons shrink and wrap so five of them fit on a phone or tablet, and the phone header tightens so those buttons stay on the screen. Quick Look still offers 1 through the top number, and Bigger or Smaller is still two piles.

## 2026-11-23 — Letter Land: 5 choices and little letters
- Letter rounds show 5 choices (1 correct letter + 4 different ones, never a copy of the right letter). The tiles wrap and shrink so five big tap targets still fit on a phone or tablet.
- Little letters from the start: about half of find-the-letter rounds use little letters for the prompt and the choices, and the rest stay big letters. Level 6 still matches a big letter to its little letter. Yaya still says the letter name, so a little "a" is spoken as the letter, not the word.

## 2026-11-18 — Batch 2 (commit 7139384)
- Save code: press-and-hold Grown-ups button on the map; "Get my code" / "Enter a code" (VROOM-… base32 with checksum + version), preview and confirm before overwrite; bad codes rejected.
- Quick Look slower: 2.5s at L1 down to 1.5s at L6.
- Bigger or Smaller: "Fewer means the little pile" hint (spoken + badge) with big-gap piles until 3 first-try fewer answers in a row; returns after a miss.
- Rex the dino: second buddy unlocks at 39 stars, ROAR stomp on correct answers, 12 accessories at 42–75.
- Car garage: opens at 78, new car every 3 stars (24 cars, 78–147), tap to move/swap; extras at 100/125/150/200; golden cars every 5 stars 152–267; endless trophies every 20 after.
- Rewards in series with a next-prize silhouette + "N more stars!" on the map.
- Letter Land: 7th path, find the letter from 3 (M, P, A first, up to all 26; lowercase and big-to-little matching at L5–6).
- Anti-spam on all paths: answers disabled until Yaya finishes speaking (fallback timer); only the first tap counts toward a star.

## 2026-11-17 — Map update (commit 4ce66f6)
- Rebuilt as a map game with 6 paths, levels 1–6, 3 right in a row to level up, stars only for a correct first try.
- Count (up to 5 → 20, rows of 10 at top levels), Add (two groups with a gap that zoom together; up to 5 → 20), Take Away (items visibly leave; from 5 → 20), Bigger or Smaller (tap the pile with more; "fewer" at L5–6), Find the Number ("Tap 7!", up to 20), Quick Look (flash 1–5 items).
- Yaya reads every question aloud (spoken prompts never reveal the answer).
- Dress Up for Yaya: Head, Face, Back, Hold slots; 12 items unlocking every 3 stars (3–36).
- Old saves migrate: stars kept, old level maps onto Count.

## 2026-11-17 — Initial publish (commit d95bf84)
- Vroom Count: count cars, balls, penguins, trucks, rockets with Yaya; BOOM + confetti on correct answers.
