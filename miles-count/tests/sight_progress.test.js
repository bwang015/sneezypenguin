const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Sight = require("../src/sight_progress.js");

const EXPECTED = [
  "a", "and", "away", "big", "blue", "can", "come", "down", "find", "for",
  "funny", "go", "help", "here", "I", "in", "is", "it", "jump", "little",
  "look", "make", "me", "my", "not", "one", "play", "red", "run", "said",
  "see", "the", "three", "to", "two", "up", "we", "where", "yellow", "you",
  "all", "am", "are", "at", "be", "do", "good", "have", "he", "no",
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
});

describe("adaptive unlocking", () => {
  it("starts with the first 5 words unlocked", () => {
    const s = Sight.defaultSight();
    assert.equal(s.unlockedCount, 5);
    assert.deepEqual(Sight.unlockedWords(s), ["a", "and", "away", "big", "blue"]);
  });

  it("unlocks the next deck word after 3 Got it in a row", () => {
    let s = Sight.defaultSight();
    let r = Sight.applyGotIt(s, "a");
    assert.equal(r.sight.streak.a, 1);
    assert.equal(r.newWord, "");
    r = Sight.applyGotIt(r.sight, "a");
    assert.equal(r.sight.streak.a, 2);
    r = Sight.applyGotIt(r.sight, "a");
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "can");
    assert.equal(r.sight.unlockedCount, 6);
    assert.ok(r.sight.mastered.indexOf("a") >= 0);
    assert.deepEqual(Sight.unlockedWords(r.sight).slice(-1), ["can"]);
  });

  it("does not unlock past 50 words", () => {
    let s = Sight.defaultSight();
    s.unlockedCount = 50;
    s.mastered = Sight.SIGHT_WORDS.slice(0, 49);
    s.streak.no = 2;
    const r = Sight.applyGotIt(s, "no");
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "");
    assert.equal(r.sight.unlockedCount, 50);
  });
});

describe("streak, mastery, and persistence", () => {
  it("resets a streak on Try again and keeps mastery once earned", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "and").sight;
    s = Sight.applyGotIt(s, "and").sight;
    s = Sight.applyGotIt(s, "and").sight;
    assert.ok(s.mastered.indexOf("and") >= 0);
    const miss = Sight.applyTryAgain(s, "and", () => 0.1);
    assert.equal(miss.sight.streak.and, 0);
    assert.ok(miss.sight.mastered.indexOf("and") >= 0);
  });

  it("round-trips progress through normalizeSight", () => {
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "big").sight;
    s = Sight.applyTryAgain(s, "blue", () => 0.9).sight;
    const loaded = Sight.normalizeSight(JSON.parse(JSON.stringify(s)));
    assert.equal(loaded.streak.big, 1);
    assert.equal(loaded.streak.blue || 0, 0);
    assert.ok(loaded.missed.indexOf("blue") >= 0);
    assert.equal(loaded.unlockedCount, 5);
    assert.equal(loaded.gotTotal, 1);
  });

  it("fills defaults for old saves with no sight field", () => {
    const loaded = Sight.normalizeSight(undefined);
    assert.equal(loaded.unlockedCount, 5);
    assert.deepEqual(loaded.mastered, []);
    assert.equal(loaded.gotTotal, 0);
  });
});

describe("missed-word rescheduling and rotation", () => {
  it("does not immediately redraw the word just marked Try again", () => {
    let s = Sight.defaultSight();
    s.lastWord = "blue";
    s = Sight.applyTryAgain(s, "blue", () => 0.1).sight;
    for (let i = 0; i < 12; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 12]));
      assert.notEqual(w, "blue");
    }
  });

  it("schedules a missed word to return 1 or 2 cards later", () => {
    const miss = Sight.applyTryAgain(Sight.defaultSight(), "away", () => 0.1);
    assert.equal(miss.sight.due.length, 1);
    assert.equal(miss.sight.due[0].word, "away");
    assert.equal(miss.sight.due[0].wait, 1);
    let shown = Sight.markShown(miss.sight, "big");
    assert.equal(shown.due[0].wait, 0);
    const next = Sight.pickSightWord(shown, seq([0.9, 0]));
    assert.equal(next, "away");
  });

  it("does not show the same word twice in a row when another active word exists", () => {
    let s = Sight.defaultSight();
    s.lastWord = "a";
    for (let i = 0; i < 20; i++) {
      const w = Sight.pickSightWord(s, seq([0.9, i / 20]));
      assert.notEqual(w, "a");
      assert.ok(["and", "away", "big", "blue"].indexOf(w) >= 0);
    }
  });

  it("may repeat the only active word", () => {
    let s = Sight.defaultSight();
    s.mastered = ["and", "away", "big", "blue"];
    s.lastWord = "a";
    const w = Sight.pickSightWord(s, seq([0.9, 0]));
    assert.equal(w, "a");
  });

  it("mixes a mastered word back in on a review draw", () => {
    let s = Sight.defaultSight();
    s.mastered = ["a"];
    s.lastWord = "and";
    const w = Sight.pickSightWord(s, seq([0.05, 0]));
    assert.equal(w, "a");
  });
});

describe("star awarding", () => {
  it("awards 1 star every 3 Got it answers", () => {
    let s = Sight.defaultSight();
    let stars = 0;
    for (let i = 0; i < 3; i++) {
      const r = Sight.applyGotIt(s, "a");
      stars += r.stars;
      s = r.sight;
      s.streak.a = 0;
    }
    assert.equal(stars, 1);
    assert.equal(s.gotTotal, 3);
  });

  it("awards a bonus star when a word is mastered", () => {
    let s = Sight.defaultSight();
    s.gotTotal = 1;
    s.streak.a = 2;
    const r = Sight.applyGotIt(s, "a");
    assert.equal(r.masteredNow, true);
    assert.equal(r.stars, 1);
  });

  it("does not award stars for Try again", () => {
    const r = Sight.applyTryAgain(Sight.defaultSight(), "a", () => 0.2);
    assert.equal(r.speak, "a");
    assert.equal(r.sight.gotTotal, 0);
  });
});
