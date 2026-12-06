# Vroom Count

A preschool game with cars and Yaya (published at `/miles-count/`): Add, Take Away, Letter Land (levels 1 to 6), and four Sounds paths (First Sound, Rhyme Time, Letter Sounds, Blend Train) with 20 small levels each.

- Up a level after 3 right first taps in a row. On the Sounds paths, 3 missed questions in a row drops one level (never below 1).
- The Sounds paths are for playing next to a grown-up. They are sound recognition only (no reading, no digraphs, no blends) and make no sound of their own: a "Say:" line tells the grown-up what to say. Blend Train opens at level 10 in both First Sound and Letter Sounds.
- Saves: localStorage key `miles-vroom-count-v1` (progress version 4) and `VROOM-` save codes (code version 3; versions 1 and 2 still load, and old Sounds levels convert to min(20, 3 x old - 2)).

Readable source is in src/; index.html is the compiled single-file build. See CHANGELOG.md.
