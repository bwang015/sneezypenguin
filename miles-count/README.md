# Vroom Count

A preschool game with cars and Yaya (published at `/miles-count/`): Add, Take Away, Letter Land (levels 1 to 6), four Sounds paths (First Sound, Rhyme Time, Letter Sounds, Blend Train) with 20 small levels each, and Sight Words flashcards.

- Up a level after 3 right first taps in a row. On the Sounds paths, 3 missed questions in a row drops one level (never below 1).
- The Sounds paths are for playing next to a grown-up. They are sound recognition only (no reading, no digraphs, no blends). A "Say:" line tells the grown-up what to say; the device does not read the question or play letter sounds, but it still cheers after a right answer and says to try again after a miss. Blend Train opens at level 10 in both First Sound and Letter Sounds.
- Sight Words v2: 50 cards. Starts with 3 words (`go`, `up`, `no`). The front of each card is the word only. Peek or Hear Word is a hint. A cold Got it counts once per local calendar day; 3 separate days master a word and unlock the next one. Try again resets that word and brings it back soon. Stars: 1 every 3 Got it answers, plus 1 bonus star when a word is mastered. Word list: `src/sight_words.json`. Progress rules: `src/sight_progress.js`. Tests: `node --test miles-count/tests/sight_progress.test.js`.
- Saves: localStorage key `miles-vroom-count-v1` (progress version 4) and `VROOM-` save codes (code version 3; versions 1 and 2 still load, and old Sounds levels convert to min(20, 3 x old - 2)). Sight Words v2 progress (`deckVersion: 2`) is stored on the device with that save. Older Sight Words v1 progress starts the new deck at 3 words; stars and the other roads stay.

Readable source is in src/; index.html is the compiled single-file build. See CHANGELOG.md.
