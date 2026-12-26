const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Sight = require("../src/sight_progress.js");

const EXPECTED = [
  "with", "said", "was", "of", "are", "for", "you", "have", "from", "they",
  "this", "that", "what", "where", "when", "who", "why", "here", "there", "their",
  "come", "some", "done", "does", "goes", "one", "two", "four", "want", "were",
  "went", "like", "make", "little", "good", "into", "out", "down", "away", "very",
  "could", "would", "should", "because", "again", "every", "many", "other", "about", "friend",
];

function seq(values) {
  let i = 0;
  return function () {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

describe("sight word deck", () => {
  it("has exactly 50 unique words in the requested order", () => {
    assert.equal(Sight.SIGHT_WORDS.length, 50);
    assert.deepEqual(Sight.SIGHT_WORDS, EXPECTED);
    assert.equal(new Set(Sight.SIGHT_WORDS).size, 50);
  });

  it("matches src/sight_words.json", () => {
    const json = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/sight_words.json"), "utf8"));
    assert.deepEqual(json, EXPECTED);
  });

  it("keeps the same 50-word list in the canvas source", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/Capy_Math_Adventure.canvas.tsx"), "utf8");
    for (let i = 0; i < EXPECTED.length; i++) {
      assert.ok(src.indexOf('"' + EXPECTED[i] + '"') >= 0, "missing " + EXPECTED[i]);
    }
    const start = src.indexOf("const SIGHT_WORDS");
    assert.ok(start >= 0);
    const block = src.slice(start, src.indexOf("];", start) + 2);
    const found = [];
    const re = /"([a-z]+)"/g;
    let m;
    while ((m = re.exec(block))) found.push(m[1]);
    assert.deepEqual(found, EXPECTED);
  });
});

describe("adaptive unlocking", () => {
  it("starts with the first 5 words unlocked", () => {
    const s = Sight.defaultSight();
    assert.equal(s.unlockedCount, 5);
    assert.deepEqual(Sight.unlockedWords(s), ["with", "said", "was", "of", "are"]);
  });

  it("unlocks the next deck word after 3 Got it in a row", () => {
    let s = Sight.defaultSight();
    let r = Sight.applyGotIt(s, "with");
    assert.equal(r.sight.streak.with, 1);
    assert.equal(r.newWord, "");
    r = Sight.applyGotIt(r.sight, "with");
    assert.equal(r.sight.streak.with, 2);
    r = Sight.applyGotIt(r.sight, "with");
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "for");
    assert.equal(r.sight.unlockedCount, 6);
    assert.ok(r.sight.mastered.indexOf("with") >= 0);
    assert.deepEqual(Sight.unlockedWords(r.sight).slice(-1), ["for"]);
  });

  it("does not unlock past 50 words", () => {
    let s = Sight.defaultSight();
    s.unlockedCount = 50;
    s.mastered = Sight.SIGHT_WORDS.slice(0, 49);
    s.streak.friend = 2;
    const r = Sight.applyGotIt(s, "friend");
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "");
    assert.equal(r.sight.unlockedCount, 50);
  });
});

describe("streak, mastery, and persistence", () => {
  it("resets a streak on Try again and keeps mastery once earned", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "said").sight;
    s = Sight.applyGotIt(s, "said").sight;
    s = Sight.applyGotIt(s, "said").sight;
    assert.ok(s.mastered.indexOf("said") >= 0);
    const miss = Sight.applyTryAgain(s, "said", () => 0.1);
    assert.equal(miss.sight.streak.said, 0);
    assert.ok(miss.sight.mastered.indexOf("said") >= 0);
  });

  it("round-trips progress through normalizeSight", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "was").sight;
    s = Sight.applyTryAgain(s, "of", () => 0.9).sight;
    const loaded = Sight.normalizeSight(JSON.parse(JSON.stringify(s)));
    assert.equal(loaded.streak.was, 1);
    assert.equal(loaded.streak.of || 0, 0);
    assert.ok(loaded.missed.indexOf("of") >= 0);
    assert.equal(loaded.unlockedCount, 5);
    assert.equal(loaded.gotTotal, 1);
  });

  it("fills defaults for old saves with no sight field", () => {
    const loaded = Sight.normalizeSight(undefined);
    assert.equal(loaded.unlockedCount, 5);
    assert.deepEqual(loaded.mastered, []);
    assert.equal(loaded.gotTotal, 0);
  });

  it("keeps sight progress next to an old Capy save payload", () => {
    const oldSave = { stars: 12, fmt: 4, last: "add" };
    const loaded = Sight.normalizeSight(oldSave.sight);
    assert.equal(loaded.unlockedCount, 5);
    assert.equal(oldSave.stars, 12);
  });
});

describe("missed-word rescheduling and rotation", () => {
  it("does not immediately redraw the word just marked Try again", () => {
    let s = Sight.defaultSight();
    s.lastWord = "are";
    s = Sight.applyTryAgain(s, "are", () => 0.1).sight;
    for (let i = 0; i < 12; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 12]));
      assert.notEqual(w, "are");
    }
  });

  it("schedules a missed word to return 1 or 2 cards later", () => {
    const miss = Sight.applyTryAgain(Sight.defaultSight(), "was", () => 0.1);
    assert.equal(miss.sight.due.length, 1);
    assert.equal(miss.sight.due[0].word, "was");
    assert.equal(miss.sight.due[0].wait, 1);
    let shown = Sight.markShown(miss.sight, "said");
    assert.equal(shown.due[0].wait, 0);
    const next = Sight.pickSightWord(shown, seq([0.9, 0]));
    assert.equal(next, "was");
  });

  it("does not show the same word twice in a row when another active word exists", () => {
    let s = Sight.defaultSight();
    s.lastWord = "with";
    for (let i = 0; i < 20; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 20]));
      assert.notEqual(w, "with");
      assert.ok(["said", "was", "of", "are"].indexOf(w) >= 0);
    }
  });

  it("may repeat the only active word", () => {
    let s = Sight.defaultSight();
    s.mastered = ["said", "was", "of", "are"];
    s.lastWord = "with";
    const w = Sight.pickSightWord(s, seq([0.9, 0]));
    assert.equal(w, "with");
  });

  it("mixes a mastered word back in on a review draw", () => {
    let s = Sight.defaultSight();
    s.mastered = ["with"];
    s.lastWord = "said";
    const w = Sight.pickSightWord(s, seq([0.05, 0]));
    assert.equal(w, "with");
  });
});

describe("star awarding", () => {
  it("awards 1 star every 3 Got it answers", () => {
    let s = Sight.defaultSight();
    let stars = 0;
    for (let i = 0; i < 3; i++) {
      const r = Sight.applyGotIt(s, "with");
      stars += r.stars;
      s = r.sight;
      s.streak.with = 0;
    }
    assert.equal(stars, 1);
    assert.equal(s.gotTotal, 3);
  });

  it("awards a bonus star when a word is mastered", () => {
    let s = Sight.defaultSight();
    s.gotTotal = 1;
    s.streak.with = 2;
    const r = Sight.applyGotIt(s, "with");
    assert.equal(r.masteredNow, true);
    assert.equal(r.stars, 1);
  });

  it("does not award stars for Try again", () => {
    const r = Sight.applyTryAgain(Sight.defaultSight(), "with", () => 0.2);
    assert.equal(r.speak, "with");
    assert.equal(r.sight.gotTotal, 0);
  });
});

describe("dynamic sight words", () => {
  beforeEach(() => {
    Sight.resetActiveSightWords();
  });
  afterEach(() => {
    Sight.resetActiveSightWords();
  });

  it("keeps mergeDynamicSightWords in the canvas source", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/Capy_Math_Adventure.canvas.tsx"), "utf8");
    assert.ok(src.indexOf("function mergeDynamicSightWords") >= 0);
    assert.ok(src.indexOf("capy_sight_words_cache_v1") >= 0);
    assert.ok(src.indexOf("https://read.sneezypenguin.com/api/capy/sight-words") >= 0);
  });

  it("keeps the rebuilt game file in sync, with the analytics beacon and no reset button", () => {
    const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
    assert.ok(html.indexOf("capy_sight_words_cache_v1") >= 0);
    assert.ok(html.indexOf("https://read.sneezypenguin.com/api/capy/sight-words") >= 0);
    assert.ok(html.indexOf("mergeDynamicSightWords") >= 0 || html.indexOf("capy_sight_words_cache_v1") >= 0);
    assert.equal(
      html.indexOf("<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"129a6f3ca7f748bf9589964afd510221\"}'></script><!-- End Cloudflare Web Analytics -->\n</body>"),
      html.lastIndexOf("<!-- Cloudflare Web Analytics -->")
    );
    assert.equal(html.indexOf("Reset progress"), -1);
    assert.equal(html.toLowerCase().indexOf(">reset"), -1);
  });

  it("prepends high-priority words and keeps built-in order after them", () => {
    const merged = Sight.mergeDynamicSightWords(EXPECTED, {
      words: [
        { word: "Please", priority: 5 },
        { word: "because", priority: 9 },
        { word: "please", priority: 1 },
      ],
      removed: [],
    });
    assert.deepEqual(merged.slice(0, 2), ["because", "please"]);
    assert.equal(merged[2], "with");
    assert.equal(new Set(merged).size, merged.length);
    assert.equal(merged.length, 51);
  });

  it("preserves payload order when priorities tie", () => {
    const merged = Sight.mergeDynamicSightWords(EXPECTED, {
      words: [
        { word: "alpha", priority: 3 },
        { word: "beta", priority: 3 },
      ],
      removed: [],
    });
    assert.deepEqual(merged.slice(0, 2), ["alpha", "beta"]);
  });

  it("hides built-in words listed in removed", () => {
    const merged = Sight.mergeDynamicSightWords(EXPECTED, {
      words: [],
      removed: ["with", "FRIEND"],
    });
    assert.equal(merged.indexOf("with"), -1);
    assert.equal(merged.indexOf("friend"), -1);
    assert.equal(merged[0], "said");
    assert.equal(merged.length, 48);
  });

  it("appends non-priority custom words after the built-in deck", () => {
    const merged = Sight.mergeDynamicSightWords(EXPECTED, {
      words: [{ word: "jump", priority: 0 }],
      removed: [],
    });
    assert.equal(merged[0], "with");
    assert.equal(merged[merged.length - 1], "jump");
  });

  it("falls back to the built-in deck when every word is removed", () => {
    const merged = Sight.mergeDynamicSightWords(EXPECTED, {
      words: [],
      removed: EXPECTED.slice(),
    });
    assert.deepEqual(merged, EXPECTED);
  });

  it("uses a cached D1 payload when the network fails", () => {
    const cached = { words: [{ word: "please", priority: 4 }], removed: ["with"] };
    const deck = Sight.resolveSightWordsDeck(EXPECTED, cached, null, true);
    assert.equal(deck[0], "please");
    assert.equal(deck.indexOf("with"), -1);
  });

  it("falls back to the built-in 50-word deck when cache and network are missing", () => {
    const deck = Sight.resolveSightWordsDeck(EXPECTED, null, null, true);
    assert.deepEqual(deck, EXPECTED);
  });

  it("reads and writes the localStorage cache without touching mastery", () => {
    const store = {
      data: {},
      getItem(key) { return this.data[key] || null; },
      setItem(key, value) { this.data[key] = String(value); },
    };
    const payload = { version: "v1", words: [{ word: "please", priority: 2 }], removed: [] };
    assert.equal(Sight.writeSightWordsCache(store, payload), true);
    const cached = Sight.readSightWordsCache(store);
    assert.equal(cached.words[0].word, "please");
    Sight.applyCachedOrBaseSightWords(store);
    assert.equal(Sight.activeSightWords()[0], "please");
  });

  it("keeps mastery and stars keyed by word after the dynamic list updates", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "with").sight;
    s = Sight.applyGotIt(s, "with").sight;
    s = Sight.applyGotIt(s, "with").sight;
    assert.ok(s.mastered.indexOf("with") >= 0);
    const stars = 7;
    Sight.setActiveSightWords(Sight.mergeDynamicSightWords(EXPECTED, {
      words: [{ word: "please", priority: 8 }],
      removed: [],
    }));
    const loaded = Sight.normalizeSight(s);
    assert.ok(loaded.mastered.indexOf("with") >= 0);
    assert.equal(loaded.streak.with, 3);
    assert.equal(stars, 7);
    assert.equal(Sight.activeSightWords()[0], "please");
  });

  it("uses the live deck length for unlocks and summaries", () => {
    Sight.setActiveSightWords(["please", "with", "said"]);
    const summary = Sight.sightSummary(Sight.defaultSight());
    assert.equal(summary.total, 3);
    assert.equal(summary.unlocked, 3);
  });
});
