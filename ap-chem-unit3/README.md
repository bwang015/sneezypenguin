# AP Chem Unit 3 Quest

An interactive, single-file study guide for **AP Chemistry Unit 3 — Properties of Substances and Mixtures** (18–22% of the AP exam), organized by College Board CED topics 3.1–3.13.

Live site (once published): https://bwang015.github.io/ap-chem-unit3/

## What's inside
- **13 topic pages** (3.1 IMFs → 3.13 Beer–Lambert): summary, key equations, "exam traps", and inline SVG diagrams where helpful.
- **3 levels per topic** — Level 1 recall, Level 2 apply, Level 3 AP-style. Clear a level with all-but-one right (e.g. 3/4) to unlock the next. 156 original multiple-choice questions.
- **Stepped hints** (1–3 per question: nudge → key idea → near-solution). Hints cost a little XP, never block you.
- **Guided problems** (9) for the calculation topics (gas law, molarity/dilution, photon energy, photoelectric effect, Beer–Lambert): enter or pick each intermediate step and get feedback per step.
- **Mixed quiz** (15 random questions from the whole bank, score at end with a topic breakdown).
- **Formula sheet** marked "Given" vs "Memorize", **5 FRQ-style prompts** with show-answer model responses, and links to sources.
- XP, ranks, level badges and best scores saved in `localStorage` (this browser only). A *Reset progress* button is on the home page.
- Accessibility: correctness is always shown with ✓/✗ icons **and** words (plus border style), never color alone. Keyboard-usable, mobile-friendly.

## Files
- `index.html` — the built, self-contained site (inline CSS/JS; no external requests, no images).
- `src/` — readable source: `index.src.html`, `style.css`, `app.js`, `diagrams.js`, `extra.js` (formula sheet, FRQs, resources), `topics/3.N.js` (one file per CED topic), and `build.py`.
- Rebuild: `python3 src/build.py` (writes `index.html` next to `src/`).

## Publish on GitHub Pages
Push to `main`, then Settings → Pages → Branch `main` / root.

## Sources & credits
All explanations and questions were written fresh for this guide. Content was organized against:
- College Board, *AP Chemistry Course and Exam Description* (Unit 3 learning objectives, exclusions, equation sheet) and *Course at a Glance*.
- Gordon Watson's AP Chemistry Unit 3 notes (CC BY-NC-SA 4.0) and resource page: https://chemistry-teaching-resources.com/APChemUnit3.html

Non-commercial study aid. "AP" is a trademark of College Board, which is not affiliated with this project.

## Notes on scope
- The photoelectric effect (3.12) is included as a clearly labelled *bonus*; it is not in the 2024 CED's Unit 3 text.
- Colligative properties, molality, percent concentration and phase diagrams are CED exclusions and are only mentioned as "not assessed".
