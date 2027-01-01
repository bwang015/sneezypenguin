# Capy's Learning Adventure

**Math, reading, trivia, and sight-word flashcards for little learners.** Capy the capybara (and, later, Marina the Mermaid) cheer the player on through short, friendly practice games made for late kindergarten into 1st grade, with two newer math paths that keep going into early 3rd grade.

Play it here: https://sneezypenguin.com/capy-math/

## What's inside

**Reading**
- 🔤 **Word Pond**: Capy says a word out loud, and the player taps it from four written words. The words come from a beginning-reader list (sight words like *the, has, goes* and short words like *sun, top, bus*). The wrong answers are look-alike words (*has / hat / his / had*), so the player has to really look at the letters. Missed words come back sooner, and known words show up less often.
- 🃏 **Sight Words**: flashcards that start from 50 built-in words. The deck starts with 5 words. The card front is the word only. **Peek** or **Hear Word** is a hint, then **Got it** or **Try again**. A cold Got it counts once per local day; 3 separate days master a word and unlock the next one. A cold Try again on a mastered word drops it to Needs review at 2/3 days. Try again brings a word back soon. The game can load an updated list from the reading platform, keep a local copy for offline play, and optionally sign in to sync progress. Word list: `src/sight_words.json`. Progress rules: `src/sight_progress.js`. Tests: `node --test capy-math/tests/sight_progress.test.js`.

**Math** (the first seven paths keep every number under 100)
- ➕ **Pond Picnic**: adding, including "Split it" for two-digit sums (add the tens, then the ones, then put them together)
- ➖ **Swim Away**: taking away
- ❓ **Hidden Snack**: find the missing number
- 🧱 **Ten Boats**: tens (long boats) and ones (little capys)
- ⚖️ **Bigger Capy**: comparing numbers with <, =, >
- 🦘 **Hop Path**: skip counting
- 📖 **Capy Stories**: short word problems
- 🌱 **Shape Garden** (50 small levels): flat and solid shapes, sides and corners, patterns and number rules, equal parts, symmetry, then fractions with pictures (halves to eighths, comparing, equal fractions)
- 📏 **Capy Measures** (50 small levels): longer / shorter, balances, picture and bar graphs, tally marks, clocks (hour, half hour, 5 minutes, 1 minute), coins and dollars, rulers in inches and centimeters, pictographs, line plots, elapsed time, perimeter and area

Shape Garden and Capy Measures are drawn entirely in code and read each question aloud. The voice is the browser's built-in speech. On iPhone and iPad it is unlocked by the first tap, and if a line doesn't start by itself the 🔊 button pulses and says "Tap to hear" (check that the ring/silent switch is on ring). Answers never depend on color: shapes, sizes, labels, ✓ / ✗ and dashed borders carry the meaning.

**Trivia**
- 💡 **Capy Trivia**: five short questions on one topic, with two answers each. This week's topics are plants and trees, everyday inventions, bugs, rocks and fossils, things that go, seasons, and on the farm (10 questions on each topic). A big picture (an emoji) sits with the question. Speaker buttons read the question or one answer, and only when tapped. Three or more right earns one star. The level bar moves up once per starred round, and after 7 starred rounds the path is mastered.

## Stars and prizes

- A star comes only from a right answer on the **first tap**, so guessing doesn't pay. Answers stay off until the question is ready, and a fast double tap can't sneak a star in.
- Three first-try answers in a row move a path up a level (6 levels in the first eight paths). In Shape Garden and Capy Measures, 3 in a row or 4 of the last 5 moves up one of 50 small levels, with a small celebration each time; 3 missed questions in a row quietly moves down one level.
- Stars dress up Capy (hats, glasses, necklaces and more, up to 150 stars). At **160 stars** the player meets **Marina the Mermaid**, with 8 hair colors to pick from and a long prize ladder all the way to **500 stars**: shell crowns, sparkly tails, a seahorse pet, an ocean map, a dolphin friend, a coral castle, and finally the Mermaid Queen crown and trophy.
- **Path prizes**: Shape Garden and Capy Measures each have ten prizes, one every 5 levels, won by reaching that level. They are not tied to stars, so the star ladder above is unchanged, and they are never taken away.
- **Head start**: if the older math paths are at Level 4 or higher, the new paths start at Level 20 (with the prizes for levels 5–20). Otherwise they start at Level 1.
- **Capy Trivia** adds one star when a round has 3 or more right out of 5. That star joins the same count as the other paths. After 7 starred rounds, more trivia rounds are just for fun and do not add stars.
- **Sight Words** adds 1 star every 3 Got it answers, plus 1 bonus star when a word is mastered. Those stars join the same count as the other paths.
- The map always shows the next prize and how many more stars it takes. The star count never goes down.


## Levels (Shape Garden and Capy Measures)

Each of these two paths has 50 small levels, about one MAP Growth math RIT point each (approx., NWEA national norms). Level ≈ RIT − 150.
- Levels 1–10 ≈ RIT 150–159 (fall / mid kindergarten)
- Levels 11–20 ≈ RIT 160–169 (end of kindergarten / start of 1st grade)
- Levels 21–30 ≈ RIT 170–179 (mid-to-late 1st grade)
- Levels 31–40 ≈ RIT 180–189 (mid 2nd grade)
- Levels 41–50 ≈ RIT 190–199 (late 2nd grade into 3rd grade)

A new player on a fresh device starts at Level 1. A head start to Level 20 is given only when an older math path on that device is already at Level 4 or higher.

## For grown-ups

- Progress saves on the device (no account, no internet needed after it loads). Sight Words progress is stored with that same save. Save codes stay version 4 and still load; a code does not pack Sight Words, so loading a code keeps this device's Sight Words progress.
- Press and hold **🔒 Grown-ups** on the map for:
  - **Save code**: "Get my code" shows a code like `CAPY-040Z-8GGK-…` that holds all of the saved progress. On another device, "Enter a code" shows a preview and asks before replacing anything. The code never leaves the device unless you copy it.
  - **Word list**: which reading words are solid, still learning, or shaky.
  - **Set a path's level**: move any path to any level (Shape Garden and Capy Measures 1–50, older paths 1–6, Capy Trivia 1–7). Stars and prizes are never removed. Moving Capy Trivia does not add stars either. Older save codes still load; a code from before trivia just starts that path at Level 1. A trivia level from last week's 14-topic list is kept, but not above Level 7.
  - The full prize ladder.

## Updating the word list

The word list is at the top of `Capy_Math_Adventure.canvas.tsx` (`WORD_LIST`, `SHAKY_WORDS`, `LOOKALIKES`). Add new words from each book to the **end** of the list (save codes refer to list positions), give each one a few look-alike words, then rebuild the single HTML file.

Everything is one self-contained HTML file. The kid-friendly letters in Word Pond use the Andika font (SIL Open Font License 1.1), embedded in the page.
Readable source is in src/; index.html is the compiled single-file build. See CHANGELOG.md.
