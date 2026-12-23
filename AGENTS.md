# AGENTS.md

Instructions for AI coding agents working in this repository.

## What this site is

Sneezy Penguin is a **public** hub of kids' learning games at [https://sneezypenguin.com](https://sneezypenguin.com).

It is served by GitHub Pages from the `main` branch, **repo root**, of `bwang015/sneezypenguin`. The `CNAME` file sets the custom domain to `sneezypenguin.com`. `.nojekyll` tells Pages not to run Jekyll.

**A push to `main` publishes the live site immediately.** Never push to `main` yourself — see [Workflow](#workflow).

## Layout

### Home page

The hub is a single file, `index.html` (no build step). Cards are rendered from the `GAMES` array near the top of the `<script>` block.

To add a card, append one object and put the game in a matching folder. Use a root-relative `url` that starts with `/`:

```js
{
  title: "My New Game",
  description: "A short, friendly sentence about what it is.",
  url: "/my-new-game/",
  emoji: "🎲",
  audience: "Everyone"
}
```

Fields: `title`, `description`, `url`, `emoji`, `audience`.

Current cards: Capy's Learning Adventure (`/capy-math/`, Kindergarten), Vroom Count (`/miles-count/`, Preschool), AP Chem Unit 3 Quest (`/ap-chem-unit3/`, High school), Reader (`https://read.sneezypenguin.com/`, Sign in).

The Reader card is the one exception to the root-relative `url` rule: it points at the reading platform on its own subdomain.

### Reading platform

`platform/` is a Cloudflare Worker + Static Assets + D1 app for `read.sneezypenguin.com`. It is **not** published by GitHub Pages. Boyang authorized Workers + D1 for this platform (an exception to hard rule 8). Public git must use only generic labels (`Phonics Track`, `Sight-Word Track`, `Reader`, `Admin`). Private track labels live only in D1 `track_admin_meta`, seeded outside git. Do not add a reset button to kid-facing reader UI. Every HTML page under `platform/public/` must keep the Cloudflare Web Analytics snippet. See `platform/README.md` for migrate, secret, and deploy commands.

### Games

Each game is a self-contained `index.html`, plus readable `src/`, a `README.md`, and a `CHANGELOG.md`.

**Capy's Learning Adventure** (`capy-math/`) — math and reading for late kindergarten into 1st grade (Capy the capybara; later, Marina the Mermaid). Source: `src/Capy_Math_Adventure.canvas.tsx`. `index.html` is the compiled single-file game. The original script `src/build_capy.py` needs esbuild, React shims, a prebatch HTML shell, and an Andika font file that are **not in this repo** (it also assumes older folder names). **Do not run that script here.** Edit the compiled `index.html` carefully and make the same change in the `.canvas.tsx` file. localStorage key: `capy-math-adventure-v1`. Save codes start with `CAPY-`.

**Vroom Count** (`miles-count/`) — early math (Add, Take Away), Letter Land, phonics (First Sound, Rhyme Time, Letter Sounds, Blend Train), and Sight Words, with Yaya (and later Rex). Count, Bigger or Smaller, Find the Number, and Quick Look are retired from the map but still have saved levels; do not remove them from `MODES` (save codes depend on its order). The folder name `miles-count` is historical — do not rename it. Source: `src/Miles_Vroom_Count.canvas.tsx`. Same build situation: `src/build_miles.py` needs tooling that is **not in this repo**. Edit `index.html` carefully and mirror the change in the `.tsx`. localStorage key: `miles-vroom-count-v1` (do not rename). Save codes start with `VROOM-` (code version 3 since Dec 2026; versions 1 and 2 still load). The four Sounds paths have 20 levels (the others 6), saved progress is version 4, and old Sounds levels convert to min(20, 3 x old - 2). Sight Words v2 starts with 3 words, keeps the card front word-only until Peek or Hear Word, and masters a word after a cold Got it on 3 separate local calendar days.

**AP Chem Unit 3 Quest** (`ap-chem-unit3/`) — high-school AP Chemistry Unit 3 study guide (topics 3.1–3.13). Source: `src/index.src.html`, `src/style.css`, `src/app.js`, `src/diagrams.js`, `src/extra.js`, and `src/topics/3.N.js`. Rebuild with `python3 src/build.py` from the `ap-chem-unit3/` folder. After a rebuild, confirm the Cloudflare snippet is still present: it is in the compiled `index.html` today, but not yet in `src/index.src.html`, so add it to that shell before rebuilding or it will be dropped. localStorage key: `apchem.unit3.quest.v1`. No portable save code. This guide already has a "Reset progress" button on its home page; that is only for this high-school guide — do not copy it into the kids' games.

Never change localStorage keys, or save-code prefixes and formats, in a way that would break existing saves. Loading a code replaces progress on that device after a confirm; do not turn that into a silent merge or a reset.

## Hard rules

1. **Public site.** Never add real names of children, family, or friends; school names; locations; photos of real people; or other personal details. Character names already in the games (Capy, Marina, Yaya, Rex) are fine. Do not "clean up" historical folder names or storage keys.
2. **Cloudflare snippet.** Every HTML page must keep this Web Analytics snippet immediately before `</body>`. New pages must include it too:

   ```html
   <!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "129a6f3ca7f748bf9589964afd510221"}'></script><!-- End Cloudflare Web Analytics -->
   ```

3. **No reset in kids' games.** Do not add a reset or clear-progress button to `capy-math`, `miles-count`, or any new kids' game.
4. **Color-blind safe.** The site owner is color blind. Never convey meaning by color alone — also use icons, text, or shape.
5. **Kid-friendly.** Big touch targets, a readable font (Andika where letters matter, with a fallback), no ads, no trackers besides the Cloudflare snippet above, no external accounts, and no chat.
6. **Do not change or delete** `CNAME` or `.nojekyll`.
7. **Changelog.** Add a dated entry to the `CHANGELOG.md` of every folder you touch (and the root `CHANGELOG.md` if the home page or repo-wide docs change).
8. **Stay self-contained.** Do not add new external libraries or services unless asked. Exception: the reading platform in `platform/` may use Cloudflare Workers and D1, as authorized for `read.sneezypenguin.com`.
9. **Do not generate or add photos of real kids.**

## Workflow

**Never push to `main`, and never merge your own pull request.** Contributors — people and their AI agents — always:

1. Create a branch.
2. Make the change and test it locally.
3. Commit, push the branch, and open a **pull request** to `main`.
4. In the PR, write a plain-English description of what changed, why, and how to test it. Include a screenshot if the look of a page changed.
5. Add a dated entry to the `CHANGELOG.md` of every folder you touched, clearly describing what changed. Also update the root `CHANGELOG.md` if the home page or repo-wide docs changed.

**Alfred** (Boyang's assistant) automatically reviews every pull request. The review checks that the changelog clearly describes what changed, that the hard rules in this file were followed, and that privacy was protected: no real names of children, family, or friends; no school names; no locations; and no photos of real people.

If the PR passes, Alfred approves and merges it. Merging to `main` is what publishes the site.

If something needs to be fixed, Alfred leaves a **request changes** review that lists what to do. Do not merge it yourself. Read those review comments, fix the issues, and push the fixes to the **same branch**. That triggers a new review.

Before opening the PR, run the checks in **Testing** below and say in the PR which ones you ran.

Explain your work to the person who asked for the change in plain, non-technical language. Ask them first before a big change: a new game, removing a feature, or changing how progress or save codes work.

## Testing

### Local test

From the repo root:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/` (home) or a game such as `http://localhost:8080/miles-count/`. Check the browser console for errors. Also try a narrow phone-sized window and a tablet-sized window.

### Checklist for every change to a game

1. **No console errors** on load and while playing.
2. **Fits on screen** on phone and tablet sizes, in portrait and landscape, with no answer buttons cut off.
3. **Saves still load.** Progress saved before your change still loads afterward, and an old save code still loads.
4. **Spoken prompts work on iPhone and iPad (Safari).** See below. This has broken twice, so check it every time you touch audio, prompts, screen flow, or timers.
5. **Hard rules** above still hold: the analytics snippet is present once, there is no reset button in kids' games, and nothing relies on color alone.

### Speech on iOS Safari (read this before touching audio)

The games read prompts aloud with the browser's built-in speech (`speechSynthesis`). iOS Safari (iPhone and iPad) is strict about it, and desktop Chrome will **not** catch these bugs:

- **Speech must start inside a tap.** The first `speechSynthesis.speak()` must run synchronously inside a user tap handler (`click`, `pointerup`, or `touchend`; iOS does not count `touchstart` or `pointerdown`). That unlocks speech for the rest of the page session. Speech that first starts from a `setTimeout`, a `useEffect`, an animation or game loop, or after an `await` is silently dropped.
- **Unlock early.** On the first tap anywhere (Start/Play), speak something short right away (for example "Vroom!" or the first prompt) so later timed prompts are allowed. Capy's Learning Adventure listens for the first tap anywhere and says a short "Hi!" (see `installSpeechUnlock()` in `capy-math/src/Capy_Math_Adventure.canvas.tsx`); Vroom Count uses the same approach with a short "Vroom!".
- **Do not force a voice** (`utterance.voice = ...`) or a language that may not exist on the device; iOS may ignore the utterance.
- **Be careful with `cancel()` then `speak()`.** Calling `speak()` immediately after `cancel()` can drop the new line on Safari. Only cancel when something is speaking, or wait a moment before speaking.
- **Keep a reference** to the current `SpeechSynthesisUtterance` (for example, in a module-level variable) so it isn't garbage-collected mid-sentence and `onend` still fires.
- **Never block the game on `onend`.** Always have a fallback timeout in case the device never reports the end.
- **Always offer a replay button** (🔊) for each prompt (except on Vroom Count's Sounds paths, where a grown-up reads the "Say:" line, so there is no question prompt or 🔊 button; after-answer praise and try-again still speak), so a child or parent can tap to hear it if an automatic prompt didn't play. Better: when an automatic prompt has not started after about 1.5 seconds (no `onstart`), make the 🔊 button pulse and add a text label, not only an animation or color.
- **Silent switch.** On iPhone and iPad, silent mode can mute speech even when other sounds play. If testing shows no sound, turn silent mode off first, then retest. Do not mistake this for a bug, and do not mistake a real bug for this.

Also call `speechSynthesis.resume()` before every `speak()`.

Desktop stand-in (not a replacement for a real device): in a test, replace `speechSynthesis` with a mock that silently drops any `speak()` made outside a `click`/`pointerup`/`touchend` handler before the first unlocked speak, and any `speak()` made within about 40 ms after `cancel()`. Then check that prompts still start.

How to test: on a real iPhone or iPad in Safari, with silent mode **off** and volume up, load the page fresh (close the tab first), tap Start, and confirm you hear the first prompt, a prompt on the next question that plays without a tap, and the 🔊 replay. If you can't test on a real device, say so in the PR so the owner can check it after merge.

## Common requests

**Add a new game card.** Add an object to `GAMES` in the root `index.html` (see the example above). Put the game files in a matching folder. Include the Cloudflare snippet, a `README.md`, and a `CHANGELOG.md`. Ask first if this is a whole new game.

**Change text on a card.** Edit the matching object in the `GAMES` array in the root `index.html`. That is the only change needed for the title, description, emoji, or audience label.

**Tweak a game's difficulty or content.**

- **Capy** (`capy-math`): the Word Pond list is at the top of `src/Capy_Math_Adventure.canvas.tsx` (`WORD_LIST`, `SHAKY_WORDS`, `LOOKALIKES`). Append new words to the **end** of `WORD_LIST` (save codes use list positions; do not reorder or delete). Math questions are built by `makeAdd`, `makeSub`, `makeMissing`, `makePlace`, `makeCompare`, `makeSkip`, `makeStory`, and `makeQ` in the same file. Mirror any edit in the compiled `index.html`.
- **Vroom Count** (`miles-count`): levels and prompts live in `src/Miles_Vroom_Count.canvas.tsx` (`makeQ`, `promptFor`, and the per-mode helpers). Letter order and unlocks: `LETTER_ORDER` and `letterPool`. Phonics content: `FIRST_WORDS` / `FS_LEVEL_SOUNDS` (First Sound), `RHYMES` (Rhyme Time), `LS_LEVEL_LETTERS` (Letter Sounds), `BLEND_LEVEL_WORDS` / `BLEND_ADD` (Blend Train), and `PHON` (the grown-up's "Say:" line for each sound). The Sounds paths are for playing next to a grown-up: the question is never spoken (no 🔊 button, no "Listen first"), but after an answer Yaya still praises or says try again, using the same lines as before (`phonAnswer` / `phonMissTip`). The first-tap "Vroom!" unlock still runs on a Sounds card so that praise works on iPad Safari. Keep picture words free of digraphs and blends. Sight Words: keep `SIGHT_WORDS` in the canvas, `src/sight_progress.js`, and `src/sight_words.json` in the same order; do not reorder or delete words. Mirror the compiled `index.html`.
- **AP Chem** (`ap-chem-unit3`): one file per topic in `src/topics/3.N.js`; formula sheet, FRQs, and resources in `src/extra.js`. Then run `python3 src/build.py` and confirm the Cloudflare snippet survived.

**Fix a typo.** Change it in the source of truth (`src/` when the game has a working build; both `src/` and `index.html` for Capy and Vroom Count; the root `index.html` for home-page text), rebuild if that game has a working build, and add a short CHANGELOG line.
