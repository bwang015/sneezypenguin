# Number Dash

A preschool driving game: a penguin zooms down a five-lane road, and the player steers to the matching number or letter.

Play it here: https://sneezypenguin.com/number-dash/

## How to play

1. Tap **Play**. The car drives forward on its own.
2. Tap the **left** or **right** half of the screen (or use the arrow keys) to change lanes. A swipe also works, but is not required.
3. When you hear “Find the 7” — or a letter — drive through the gate that shows that symbol. The question is spoken only (it is not written on the screen). Tap the speaker button to hear it again.
4. A correct gate earns a cheer, a sparkle, and a star. A wrong gate just says what you found and tries that same one again soon. There is no game over and no lives.
5. Puddles and cones only go “boing” and slow the car for a moment.
6. Between questions there is a short stretch of free driving, with a few stars to collect.

This is aimed at preschool (about ages 3–4). Numbers begin at 1–5 and grow toward 1–20. Letters start with capitals, then lowercase, then matching a big letter to its little letter. Adding (picture sums up to 10) unlocks after numbers 1–10 are going well.

## Garage

Stars unlock new car colors and hats (at 10, 25, 50, and 100). Open **Garage** from the start screen or during play to pick one. Each color also has its own door shape, so the choice is not color alone.

## For grown-ups

Press and hold **🔒 Grown-ups** for two seconds. That screen shows:

- The level and recent accuracy of each strand (numbers, letters, adding)
- A grid of items: mastered, still learning, or needing practice
- Toggles to turn a strand on or off, and a menu to set its starting level
- A **save code** (`DASH-…`) you can copy and later paste on another device. Loading a code replaces the progress on that device after you confirm. Nothing is sent to a server.

Progress is stored only in this browser (`localStorage`). The game works offline once the page has loaded. There is no reset button.

Speech starts with the first tap on **Play** (needed on iPad and iPhone). The target is not shown on screen, so a device needs a working voice to hear what to find. If a question is quiet, tap the speaker button to hear it again.

## Files

- `index.html` — the self-contained game
- `src/` — readable source (`adaptive.js`, `save.js`, `game.js`, `index.src.html`) and `build.py`
- Rebuild with `python3 src/build.py`

The Andika font (SIL Open Font License 1.1) is loaded from Google Fonts when the network is available, with ordinary system fonts as a fallback.
