# Sneezy Penguin

A kid-friendly home page for learning games, plus the games themselves in this one repo. It is published from the repo root on GitHub Pages, with the custom domain `sneezypenguin.com`.

## Files

- `index.html` — the home page (markup, styles, and script in one file)
- `CNAME` — points GitHub Pages at `sneezypenguin.com`
- `.nojekyll` — tells GitHub Pages not to run Jekyll
- `CHANGELOG.md` — dated notes on what changed
- `capy-math/` — Capy's Learning Adventure
- `miles-count/` — Vroom Count
- `ap-chem-unit3/` — AP Chem Unit 3 Quest
- `platform/` — private reading shelf at `read.sneezypenguin.com` (Cloudflare Worker + D1; not served by GitHub Pages)

## How to add a game

Open `index.html` and find the `GAMES` array at the top of the `<script>` block. Add one new object:

```js
{
  title: "My New Game",
  description: "A short, friendly sentence about what it is.",
  url: "/my-new-game/",
  emoji: "🎲",
  audience: "Everyone"
}
```

That is the only change you need. The page builds the cards from this list.

Use a root-relative URL that starts with `/` (for example `/my-new-game/`) so the link works on `sneezypenguin.com`. Put the new game itself in a matching folder of this repo. The Reader card is the exception: it uses the full `https://read.sneezypenguin.com/` address because that shelf is a separate Worker.

Keep the page public-safe: no last names, school names, photos, or other private details.

## Local preview

Open `index.html` in a browser, or from this folder run:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.
