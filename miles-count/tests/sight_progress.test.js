const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Sight = require("../src/sight_progress.js");

const EXPECTED = [
  "go", "up", "no", "yes", "car", "bus", "dog", "cat", "big", "ball",
  "sun", "hat", "cup", "bed", "mom", "dad", "bug", "run", "hop", "stop",
  "I", "me", "my", "we", "in", "on", "it", "is", "to", "at",
  "see", "can", "play", "jump", "red", "a", "the", "and", "for", "you",
  "one", "two", "not", "look", "come", "down", "here", "said", "little", "away",
];

const ROOT = path.join(__dirname, "..");
const CANVAS = fs.readFileSync(path.join(ROOT, "src/Miles_Vroom_Count.canvas.tsx"), "utf8");
const PROGRESS = fs.readFileSync(path.join(ROOT, "src/sight_progress.js"), "utf8");
const INDEX = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

function seq(values) {
  let i = 0;
  return function () {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

function extractDeck(src) {
  const start = src.indexOf("SIGHT_WORDS");
  assert.ok(start >= 0, "SIGHT_WORDS missing");
  const block = src.slice(start, src.indexOf("];", start) + 2);
  const found = [];
  const re = /"([^"]+)"/g;
  let m;
  while ((m = re.exec(block))) found.push(m[1]);
  return found;
}

beforeEach(() => {
  Sight.setClock(() => "2026-12-22");
});

afterEach(() => {
  Sight.resetClock();
});

describe("sight word deck", () => {
  it("has exactly 50 unique words in the requested v2 order", () => {
    assert.equal(Sight.SIGHT_WORDS.length, 50);
    assert.deepEqual(Sight.SIGHT_WORDS, EXPECTED);
    assert.equal(new Set(Sight.SIGHT_WORDS).size, 50);
  });

  it("matches src/sight_words.json", () => {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, "src/sight_words.json"), "utf8"));
    assert.deepEqual(json, EXPECTED);
  });

  it("starts with SIGHT_START = 3 (go, up, no)", () => {
    assert.equal(Sight.SIGHT_START, 3);
    const s = Sight.defaultSight();
    assert.equal(s.unlockedCount, 3);
    assert.equal(s.deckVersion, 2);
    assert.deepEqual(Sight.unlockedWords(s), ["go", "up", "no"]);
  });
});

describe("word-only front, hints, and color-blind cues", () => {
  it("resets hintUsed when a card is newly shown", () => {
    let hint = Sight.freshHintState();
    assert.equal(hint.hintUsed, false);
    hint = Sight.markHintUsed();
    assert.equal(hint.hintUsed, true);
    hint = Sight.freshHintState();
    assert.equal(hint.hintUsed, false);
    assert.equal(hint.peekOpen, false);
  });

  it("uses a labeled apple cue for red, never a bare color swatch", () => {
    const cue = Sight.cueFor("red");
    assert.equal(cue.emoji, "🍎");
    assert.match(cue.label, /RED/);
    assert.match(cue.label, /apple/i);
    assert.doesNotMatch(cue.label, /^red$/i);
    assert.ok(CANVAS.indexOf('red: { emoji: "🍎", label: "apple — the word RED" }') >= 0);
    assert.ok(PROGRESS.indexOf('red: { emoji: "🍎", label: "apple — the word RED" }') >= 0);
  });

  it("keeps the canvas card front word-only until Peek or Hear Word", () => {
    assert.ok(CANVAS.indexOf('data-sight-front="word-only"') >= 0);
    assert.ok(CANVAS.indexOf("Read the letters") >= 0);
    assert.ok(CANVAS.indexOf("👀 Peek") >= 0);
    assert.ok(CANVAS.indexOf("🔊 Hear Word") >= 0);
    assert.ok(CANVAS.indexOf("resetSightHint()") >= 0);
    assert.ok(CANVAS.indexOf("setSightHintUsed(fresh.hintUsed)") >= 0);
    const cardStart = CANVAS.indexOf('data-sight-front="word-only"');
    const cardEnd = CANVAS.indexOf("👀 Peek", cardStart);
    const front = CANVAS.slice(cardStart, cardEnd);
    assert.equal(front.indexOf("✨"), -1);
    assert.equal(front.indexOf("⭐"), -1);
  });
});

describe("cold vs hinted Got it and same-day cap", () => {
  it("advances box on a cold Got it and records lastColdDay", () => {
    const r = Sight.applyGotIt(Sight.defaultSight(), "go", false);
    assert.equal(Sight.wordRec(r.sight, "go").box, 1);
    assert.equal(Sight.wordRec(r.sight, "go").lastColdDay, "2026-12-22");
    assert.equal(r.advanced, true);
    assert.equal(r.masteredNow, false);
  });

  it("does not advance box or set lastColdDay after Peek / Hear Word", () => {
    const r = Sight.applyGotIt(Sight.defaultSight(), "go", true);
    assert.equal(Sight.wordRec(r.sight, "go").box, 0);
    assert.equal(Sight.wordRec(r.sight, "go").lastColdDay, "");
    assert.equal(r.advanced, false);
    assert.match(r.note, /Nice practice! Try it without Peek next time/);
    assert.equal(r.sight.gotTotal, 1);
  });

  it("does not advance box a second time on the same local date", () => {
    let s = Sight.applyGotIt(Sight.defaultSight(), "go", false).sight;
    assert.equal(Sight.wordRec(s, "go").box, 1);
    const again = Sight.applyGotIt(s, "go", false);
    assert.equal(Sight.wordRec(again.sight, "go").box, 1);
    assert.equal(again.advanced, false);
    assert.match(again.note, /Come back tomorrow for day 2\/3/);
  });

  it("shows day 3/3 and Already counted today cues", () => {
    let s = Sight.defaultSight();
    Sight.setClock(() => "2026-12-20");
    s = Sight.applyGotIt(s, "up", false).sight;
    Sight.setClock(() => "2026-12-21");
    s = Sight.applyGotIt(s, "up", false).sight;
    assert.equal(Sight.wordRec(s, "up").box, 2);
    const same = Sight.applyGotIt(s, "up", false);
    assert.match(same.note, /Come back tomorrow for day 3\/3/);
    Sight.setClock(() => "2026-12-22");
    s = Sight.applyGotIt(same.sight, "up", false).sight;
    assert.equal(Sight.wordRec(s, "up").box, 3);
    const masteredSame = Sight.applyGotIt(s, "up", false);
    assert.match(masteredSame.note, /Already counted today!/);
    assert.equal(Sight.wordRec(masteredSame.sight, "up").box, 3);
  });
});

describe("cross-day mastery unlocks one word", () => {
  it("masters after 3 separate calendar days cold and unlocks exactly 1 new word", () => {
    let s = Sight.defaultSight();
    Sight.setClock(() => "2026-12-20");
    let r = Sight.applyGotIt(s, "go", false);
    assert.equal(Sight.wordRec(r.sight, "go").box, 1);
    Sight.setClock(() => "2026-12-21");
    r = Sight.applyGotIt(r.sight, "go", false);
    assert.equal(Sight.wordRec(r.sight, "go").box, 2);
    Sight.setClock(() => "2026-12-22");
    r = Sight.applyGotIt(r.sight, "go", false);
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "yes");
    assert.equal(r.sight.unlockedCount, 4);
    assert.ok(r.stars >= 1);
    assert.match(r.note, /Bonus star/);
    assert.deepEqual(Sight.unlockedWords(r.sight), ["go", "up", "no", "yes"]);
  });

  it("does not unlock past 50 words", () => {
    let s = Sight.defaultSight();
    s.unlockedCount = 50;
    s.words.away = { box: 2, lastColdDay: "2026-12-21", lastReviewedDay: "2026-12-21" };
    for (let i = 0; i < 49; i++) {
      s.words[Sight.SIGHT_WORDS[i]] = { box: 3, lastColdDay: "2026-12-21", lastReviewedDay: "2026-12-21" };
    }
    const r = Sight.applyGotIt(s, "away", false);
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "");
    assert.equal(r.sight.unlockedCount, 50);
  });

  it("does not master from three hinted Got it answers", () => {
    let s = Sight.defaultSight();
    Sight.setClock(() => "2026-12-20");
    s = Sight.applyGotIt(s, "no", true).sight;
    Sight.setClock(() => "2026-12-21");
    s = Sight.applyGotIt(s, "no", true).sight;
    Sight.setClock(() => "2026-12-22");
    const r = Sight.applyGotIt(s, "no", true);
    assert.equal(r.masteredNow, false);
    assert.equal(Sight.wordRec(r.sight, "no").box, 0);
    assert.equal(r.sight.unlockedCount, 3);
  });
});

describe("Try again resets the Leitner box", () => {
  it("sets box = 0, clears lastColdDay, and schedules the word 1 or 2 cards later", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "go", false).sight;
    assert.equal(Sight.wordRec(s, "go").box, 1);
    const miss = Sight.applyTryAgain(s, "go", () => 0.1);
    assert.equal(Sight.wordRec(miss.sight, "go").box, 0);
    assert.equal(Sight.wordRec(miss.sight, "go").lastColdDay, "");
    assert.equal(miss.sight.due.length, 1);
    assert.equal(miss.sight.due[0].word, "go");
    assert.equal(miss.sight.due[0].wait, 1);
    let shown = Sight.markShown(miss.sight, "up");
    assert.equal(shown.due[0].wait, 0);
    const next = Sight.pickSightWord(shown, seq([0.9, 0]));
    assert.equal(next, "go");
  });

  it("does not immediately redraw the word just marked Try again", () => {
    let s = Sight.defaultSight();
    s.lastWord = "no";
    s = Sight.applyTryAgain(s, "no", () => 0.1).sight;
    for (let i = 0; i < 12; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 12]));
      assert.notEqual(w, "no");
    }
  });
});

describe("daily warm-up picker", () => {
  it("prioritizes unlocked words with box < 3 and lastColdDay !== today", () => {
    let s = Sight.defaultSight();
    s.words.go = { box: 1, lastColdDay: "2026-12-22", lastReviewedDay: "2026-12-22" };
    s.words.up = { box: 0, lastColdDay: "", lastReviewedDay: "" };
    s.words.no = { box: 2, lastColdDay: "2026-12-21", lastReviewedDay: "2026-12-21" };
    s.lastWord = "go";
    const picks = {};
    for (let i = 0; i < 30; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 30]));
      picks[w] = (picks[w] || 0) + 1;
      assert.notEqual(w, "go");
    }
    assert.ok((picks.up || 0) + (picks.no || 0) === 30);
  });

  it("mixes mastered words back in at about 30% and prefers new-day warm-up", () => {
    let s = Sight.defaultSight();
    s.unlockedCount = 4;
    s.words.go = { box: 3, lastColdDay: "2026-12-21", lastReviewedDay: "2026-12-21" };
    s.words.up = { box: 0, lastColdDay: "", lastReviewedDay: "" };
    s.words.no = { box: 0, lastColdDay: "", lastReviewedDay: "" };
    s.words.yes = { box: 0, lastColdDay: "", lastReviewedDay: "" };
    s.lastWord = "up";
    const review = Sight.pickSightWord(s, seq([0.05, 0]));
    assert.equal(review, "go");
    const learn = Sight.pickSightWord(s, seq([0.9, 0]));
    assert.ok(["no", "yes"].indexOf(learn) >= 0);
  });

  it("does not show the same word twice in a row when another word exists", () => {
    let s = Sight.defaultSight();
    s.lastWord = "go";
    for (let i = 0; i < 20; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 20]));
      assert.notEqual(w, "go");
      assert.ok(["up", "no"].indexOf(w) >= 0);
    }
  });
});

describe("v1 -> v2 migration", () => {
  it("resets Sight Words v1 while preserving stars and other game progress", () => {
    const v1 = {
      v: 4,
      stars: 17,
      levels: { add: 3, take: 2, letters: 4, fsound: 8 },
      unlocked: ["none", "racehelmet"],
      buddy: "yaya",
      sight: {
        unlockedCount: 12,
        streak: { a: 2, and: 3 },
        mastered: ["a", "and"],
        missed: ["big"],
        due: [{ word: "big", wait: 1 }],
        gotTotal: 9,
        lastWord: "big",
      },
    };
    const migrated = Sight.migrateGameSave(v1);
    assert.equal(migrated.stars, 17);
    assert.deepEqual(migrated.levels, v1.levels);
    assert.deepEqual(migrated.unlocked, v1.unlocked);
    assert.equal(migrated.sight.deckVersion, 2);
    assert.equal(migrated.sight.unlockedCount, 3);
    assert.deepEqual(migrated.sight.words, {});
    assert.deepEqual(migrated.sight.due, []);
    assert.equal(migrated.sight.gotTotal, 0);
    assert.deepEqual(Sight.unlockedWords(migrated.sight), ["go", "up", "no"]);
  });

  it("treats a missing deckVersion as v1 and starts clean", () => {
    const loaded = Sight.normalizeSight({ unlockedCount: 8, streak: { a: 1 }, mastered: ["a"] });
    assert.equal(loaded.deckVersion, 2);
    assert.equal(loaded.unlockedCount, 3);
    assert.deepEqual(loaded.mastered, []);
  });

  it("round-trips a v2 save through normalizeSight", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "go", false).sight;
    s = Sight.applyTryAgain(s, "up", () => 0.9).sight;
    const loaded = Sight.normalizeSight(JSON.parse(JSON.stringify(s)));
    assert.equal(loaded.deckVersion, 2);
    assert.equal(Sight.wordRec(loaded, "go").box, 1);
    assert.equal(Sight.wordRec(loaded, "up").box, 0);
    assert.equal(loaded.due[0].word, "up");
    assert.equal(loaded.gotTotal, 1);
  });

  it("keeps decode/encode helpers from crashing when sight is missing", () => {
    assert.doesNotThrow(() => Sight.normalizeSight(undefined));
    assert.doesNotThrow(() => Sight.migrateGameSave({ stars: 4 }));
    assert.equal(Sight.normalizeSight(undefined).unlockedCount, 3);
  });
});

describe("star awarding", () => {
  it("awards 1 star every 3 Got it answers, including hinted practice", () => {
    let s = Sight.defaultSight();
    let stars = 0;
    for (let i = 0; i < 3; i++) {
      const r = Sight.applyGotIt(s, "go", true);
      stars += r.stars;
      s = r.sight;
    }
    assert.equal(stars, 1);
    assert.equal(s.gotTotal, 3);
    assert.equal(Sight.wordRec(s, "go").box, 0);
  });

  it("awards a bonus star when a word is mastered", () => {
    let s = Sight.defaultSight();
    s.gotTotal = 1;
    s.words.go = { box: 2, lastColdDay: "2026-12-21", lastReviewedDay: "2026-12-21" };
    const r = Sight.applyGotIt(s, "go", false);
    assert.equal(r.masteredNow, true);
    assert.equal(r.stars, 1);
  });
});

describe("day progress labels", () => {
  it("uses filled vs outlined shapes plus a text label", () => {
    assert.equal(Sight.dayProgressLabel(0), "□ □ □  0/3 days");
    assert.equal(Sight.dayProgressLabel(1), "■ □ □  1/3 days");
    assert.equal(Sight.dayProgressLabel(2), "■ ■ □  2/3 days");
    assert.equal(Sight.dayProgressLabel(3), "■ ■ ■  3/3 days · Mastered");
  });
});

describe("parity with Miles_Vroom_Count.canvas.tsx", () => {
  it("keeps the same 50-word list, start count, deck version, and review rate", () => {
    assert.deepEqual(extractDeck(PROGRESS), EXPECTED);
    assert.deepEqual(extractDeck(CANVAS), EXPECTED);
    assert.ok(PROGRESS.indexOf("const SIGHT_START = 3") >= 0);
    assert.ok(CANVAS.indexOf("const SIGHT_START = 3") >= 0);
    assert.ok(PROGRESS.indexOf("const SIGHT_DECK_VERSION = 2") >= 0);
    assert.ok(CANVAS.indexOf("const SIGHT_DECK_VERSION = 2") >= 0);
    assert.ok(PROGRESS.indexOf("const SIGHT_REVIEW_RATE = 0.3") >= 0);
    assert.ok(CANVAS.indexOf("const SIGHT_REVIEW_RATE = 0.3") >= 0);
  });

  it("keeps the same Leitner, hint, migration, and local-date rules in both files", () => {
    const needles = [
      "lastColdDay",
      "lastReviewedDay",
      "deckVersion",
      "Nice practice! Try it without Peek next time",
      "Come back tomorrow for day 2/3",
      "Already counted today!",
      "apple — the word RED",
      "hintUsed",
      "getFullYear()",
      "SIGHT_REVIEW_RATE",
      "Math.min(3, rec.box + 1)",
    ];
    for (let i = 0; i < needles.length; i++) {
      const n = needles[i];
      assert.ok(PROGRESS.indexOf(n) >= 0, "progress missing " + n);
      assert.ok(CANVAS.indexOf(n) >= 0, "canvas missing " + n);
    }
    assert.ok(CANVAS.indexOf("needsSightMigration") >= 0);
    assert.ok(PROGRESS.indexOf("needsMigration") >= 0);
    assert.ok(CANVAS.indexOf("Keep this device's Sight Words v2 progress") >= 0);
  });
});

describe("rebuilt index.html safety", () => {
  it("keeps the Cloudflare beacon immediately before </body>", () => {
    const beacon = "<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"129a6f3ca7f748bf9589964afd510221\"}'></script><!-- End Cloudflare Web Analytics -->";
    const idx = INDEX.indexOf(beacon);
    assert.ok(idx >= 0, "beacon missing");
    const after = INDEX.slice(idx + beacon.length).trim();
    assert.equal(after, "</body>\n</html>");
    assert.equal(INDEX.split(beacon).length, 2);
  });

  it("has no reset or clear-progress button", () => {
    assert.equal(/reset progress/i.test(INDEX), false);
    assert.equal(/clear progress/i.test(INDEX), false);
    assert.equal(/>\s*Reset\s*</i.test(INDEX), false);
    assert.ok(INDEX.indexOf("Sight Words") >= 0);
    assert.ok(INDEX.indexOf("Peek") >= 0);
    assert.ok(INDEX.indexOf("Hear Word") >= 0);
  });
});
