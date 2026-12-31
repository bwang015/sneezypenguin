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

const ROOT = path.join(__dirname, "..");
const CANVAS = fs.readFileSync(path.join(ROOT, "src/Capy_Math_Adventure.canvas.tsx"), "utf8");
const INDEX = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const BEACON =
  "<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"129a6f3ca7f748bf9589964afd510221\"}'></script><!-- End Cloudflare Web Analytics -->";

function seq(values) {
  let i = 0;
  return function () {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

function memoryStore(init) {
  const data = Object.assign({}, init || {});
  return {
    data,
    getItem(key) { return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null; },
    setItem(key, value) { this.data[key] = String(value); },
    removeItem(key) { delete this.data[key]; },
  };
}

beforeEach(() => {
  Sight.resetActiveSightWords();
  Sight.setClock(() => "2026-12-30");
});

afterEach(() => {
  Sight.resetClock();
  Sight.resetActiveSightWords();
});

describe("sight word deck", () => {
  it("has exactly 50 unique words in the requested order", () => {
    assert.equal(Sight.SIGHT_WORDS.length, 50);
    assert.deepEqual(Sight.SIGHT_WORDS, EXPECTED);
  });

  it("matches src/sight_words.json", () => {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, "src/sight_words.json"), "utf8"));
    assert.deepEqual(json, EXPECTED);
  });

  it("starts with the first 5 words unlocked", () => {
    const s = Sight.defaultSight();
    assert.equal(s.unlockedCount, 5);
    assert.equal(s.deckVersion, 3);
    assert.deepEqual(Sight.unlockedWords(s), ["with", "said", "was", "of", "are"]);
  });
});

describe("3-day rule, once-per-day cold check, and hints", () => {
  it("advances box on a cold Got it and records lastColdDay", () => {
    const r = Sight.applyGotIt(Sight.defaultSight(), "with", false);
    assert.equal(Sight.wordRec(r.sight, "with").box, 1);
    assert.equal(Sight.wordRec(r.sight, "with").lastColdDay, "2026-12-30");
    assert.equal(r.advanced, true);
  });

  it("does not advance box after Peek / Hear Word", () => {
    const r = Sight.applyGotIt(Sight.defaultSight(), "with", true);
    assert.equal(Sight.wordRec(r.sight, "with").box, 0);
    assert.equal(r.advanced, false);
    assert.match(r.note, /Nice practice! Try it without Peek next time/);
  });

  it("does not advance box a second time on the same local date", () => {
    let s = Sight.applyGotIt(Sight.defaultSight(), "with", false).sight;
    const again = Sight.applyGotIt(s, "with", false);
    assert.equal(Sight.wordRec(again.sight, "with").box, 1);
    assert.equal(again.advanced, false);
    assert.match(again.note, /Come back tomorrow for day 2\/3/);
  });

  it("masters after 3 separate calendar days cold and unlocks exactly 1 new word", () => {
    let s = Sight.defaultSight();
    Sight.setClock(() => "2026-12-28");
    s = Sight.applyGotIt(s, "with", false).sight;
    Sight.setClock(() => "2026-12-29");
    s = Sight.applyGotIt(s, "with", false).sight;
    Sight.setClock(() => "2026-12-30");
    const r = Sight.applyGotIt(s, "with", false);
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "for");
    assert.equal(r.sight.unlockedCount, 6);
    assert.equal(Sight.wordRec(r.sight, "with").box, 3);
  });

  it("does not unlock past the live deck length", () => {
    let s = Sight.defaultSight();
    s.unlockedCount = 50;
    s.words.friend = { box: 2, lastColdDay: "2026-12-29", lastReviewedDay: "2026-12-29", correct_days: ["2026-12-28", "2026-12-29"] };
    for (let i = 0; i < 49; i++) {
      s.words[Sight.SIGHT_WORDS[i]] = { box: 3, lastColdDay: "2026-12-29", correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"] };
    }
    const r = Sight.applyGotIt(s, "friend", false);
    assert.equal(r.masteredNow, true);
    assert.equal(r.newWord, "");
    assert.equal(r.sight.unlockedCount, 50);
  });
});

describe("Try again, demotion, and unlocks", () => {
  it("says the word path still requeues 1 or 2 cards later", () => {
    const miss = Sight.applyTryAgain(Sight.defaultSight(), "was", () => 0.1, false);
    assert.equal(miss.speak, "was");
    assert.equal(miss.sight.due[0].word, "was");
    assert.equal(miss.sight.due[0].wait, 1);
    assert.ok(miss.sight.missed.indexOf("was") >= 0);
  });

  it("demotes a mastered word on a cold first-look Try again and keeps unlocked count", () => {
    let s = Sight.defaultSight();
    Sight.setClock(() => "2026-12-27");
    s = Sight.applyGotIt(s, "with", false).sight;
    Sight.setClock(() => "2026-12-28");
    s = Sight.applyGotIt(s, "with", false).sight;
    Sight.setClock(() => "2026-12-29");
    s = Sight.applyGotIt(s, "with", false).sight;
    assert.equal(s.unlockedCount, 6);
    Sight.setClock(() => "2026-12-30");
    const miss = Sight.applyTryAgain(s, "with", () => 0.1, false);
    assert.equal(miss.demoted, true);
    assert.equal(Sight.wordRec(miss.sight, "with").box, 2);
    assert.equal(Sight.wordRec(miss.sight, "with").needsReview, true);
    assert.equal(miss.sight.unlockedCount, 6);
    assert.equal(Sight.wordRec(miss.sight, "with").try_again_count, 1);
    assert.match(Sight.dayProgressLabel(2, true), /Needs review · 2\/3 days/);
    assert.match(Sight.dayProgressLabel(2, true), /■ ■ □/);
  });

  it("does not demote a hinted miss or a later practice miss the same day", () => {
    let s = Sight.defaultSight();
    s.words.with = { box: 3, lastColdDay: "2026-12-29", correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"] };
    s.mastered = ["with"];
    s.unlockedCount = 6;
    const hinted = Sight.applyTryAgain(s, "with", () => 0.2, true);
    assert.equal(hinted.demoted, false);
    assert.equal(Sight.wordRec(hinted.sight, "with").box, 3);
    const first = Sight.applyTryAgain(s, "with", () => 0.2, false);
    assert.equal(first.demoted, true);
    const later = Sight.applyTryAgain(first.sight, "with", () => 0.2, false);
    assert.equal(later.demoted, false);
    assert.equal(Sight.wordRec(later.sight, "with").box, 2);
  });

  it("re-masters only on a later date, not on the demotion day", () => {
    let s = Sight.defaultSight();
    s.words.with = { box: 3, lastColdDay: "2026-12-29", correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"] };
    s.mastered = ["with"];
    s.unlockedCount = 6;
    s = Sight.applyTryAgain(s, "with", () => 0.1, false).sight;
    const same = Sight.applyGotIt(s, "with", false);
    assert.equal(same.masteredNow, false);
    assert.equal(Sight.wordRec(same.sight, "with").box, 2);
    Sight.setClock(() => "2026-12-31");
    const later = Sight.applyGotIt(same.sight, "with", false);
    assert.equal(later.masteredNow, true);
    assert.equal(Sight.wordRec(later.sight, "with").box, 3);
    assert.equal(later.sight.unlockedCount, 6);
  });
});

describe("v2 -> v3 migration", () => {
  it("keeps mastered words, gotTotal, unlocked count, missed list, and stars", () => {
    const v2 = {
      stars: 17,
      sight: {
        unlockedCount: 8,
        streak: { said: 2, was: 1 },
        mastered: ["with"],
        missed: ["of"],
        due: [{ word: "of", wait: 1 }],
        gotTotal: 9,
        lastWord: "of",
      },
    };
    const migrated = Sight.migrateGameSave(v2);
    assert.equal(migrated.stars, 17);
    assert.equal(migrated.sight.deckVersion, 3);
    assert.equal(migrated.sight.unlockedCount, 8);
    assert.equal(migrated.sight.gotTotal, 9);
    assert.deepEqual(migrated.sight.missed, ["of"]);
    assert.equal(Sight.wordRec(migrated.sight, "with").box, 3);
    assert.equal(Sight.wordRec(migrated.sight, "said").box, 2);
    assert.equal(Sight.wordRec(migrated.sight, "said").lastColdDay, "");
    assert.equal(Sight.wordRec(migrated.sight, "was").box, 1);
  });

  it("is idempotent and never wipes data on parse errors", () => {
    const once = Sight.normalizeSight({
      unlockedCount: 7,
      streak: { are: 2 },
      mastered: ["with"],
      missed: ["of"],
      gotTotal: 4,
    });
    const twice = Sight.normalizeSight(once);
    assert.equal(twice.unlockedCount, 7);
    assert.equal(twice.gotTotal, 4);
    assert.equal(Sight.wordRec(twice, "with").box, 3);
    assert.equal(Sight.wordRec(twice, "are").box, 2);
    assert.doesNotThrow(() => Sight.normalizeSight(undefined));
    assert.doesNotThrow(() => Sight.migrateGameSave(null));
    const broken = Sight.normalizeSight({ deckVersion: 3, words: { with: { box: "nope" } }, gotTotal: 5, unlockedCount: 6, mastered: ["with"] });
    assert.equal(broken.gotTotal, 5);
    assert.equal(broken.unlockedCount, 6);
  });
});

describe("two-device merge and dirty sync", () => {
  it("does not let a stale box-3 device undo a later demotion, but a later correct day can re-master", () => {
    const stale = {
      deckVersion: 3,
      unlockedCount: 6,
      words: {
        with: { box: 3, correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"], got_it_count: 3 },
      },
    };
    const demoted = {
      deckVersion: 3,
      unlockedCount: 6,
      words: {
        with: {
          box: 2,
          correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"],
          demoted_on: ["2026-12-30"],
          try_again_count: 1,
        },
      },
    };
    const merged = Sight.mergeSightProgress(stale, { progress: demoted.words, state: { unlocked_count: 6 } });
    assert.equal(Sight.wordRec(merged, "with").box, 2);
    const remastered = Sight.mergeSightProgress(merged, {
      progress: {
        with: {
          box: 3,
          correct_days: ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-31"],
          demoted_on: ["2026-12-30"],
        },
      },
    });
    assert.equal(Sight.wordRec(remastered, "with").box, 3);
  });

  it("sends only dirty words, skips empty pushes, and keeps a key dirty if mutated in flight", () => {
    const dirty = Sight.createDirtySync();
    let s = Sight.defaultSight();
    s = Sight.applyGotIt(s, "with", false).sight;
    dirty.mark("with");
    const snap = dirty.snapshot(s, false);
    assert.deepEqual(snap.keys, ["with"]);
    s = Sight.applyGotIt(s, "with", false).sight;
    dirty.mark("with");
    dirty.ack(snap);
    assert.equal(dirty.isDirty("with"), true);
    const empty = Sight.createDirtySync();
    assert.deepEqual(empty.snapshot(Sight.defaultSight(), false).items, []);
    dirty.markAll(s);
    assert.ok(dirty.snapshot(s, true).items.length >= 1);
  });

  it("splits more than 200 items into sequential chunks of at most 200", async () => {
    const dirty = Sight.createDirtySync();
    const keys = [];
    const items = [];
    const versions = {};
    for (let i = 0; i < 201; i++) {
      const word = "chunk" + i;
      keys.push(word);
      versions[word] = 1;
      items.push({ word: word, box: 1 });
      dirty.mark(word);
    }
    const snap = { keys: keys, items: items, versions: versions, full: true };
    const chunks = Sight.chunkSnapshot(snap);
    assert.equal(Sight.SIGHT_SYNC_CHUNK, 200);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].items.length, 200);
    assert.equal(chunks[1].items.length, 1);
    const sent = [];
    const result = await Sight.pushDirtyChunks(dirty, snap, async (chunk) => {
      sent.push(chunk.items.length);
      return { ok: true, status: 200 };
    });
    assert.equal(result.ok, true);
    assert.deepEqual(sent, [200, 1]);
    assert.equal(dirty.dirtyKeys().length, 0);
  });

  it("keeps remaining keys dirty when a later chunk fails", async () => {
    const dirty = Sight.createDirtySync();
    const keys = [];
    const items = [];
    const versions = {};
    for (let i = 0; i < 201; i++) {
      const word = "fail" + i;
      keys.push(word);
      versions[word] = 1;
      items.push({ word: word, box: 1 });
      dirty.mark(word);
    }
    const snap = { keys: keys, items: items, versions: versions, full: true };
    let calls = 0;
    const result = await Sight.pushDirtyChunks(dirty, snap, async () => {
      calls += 1;
      if (calls === 1) return { ok: true, status: 200 };
      return { ok: false, status: 500 };
    });
    assert.equal(result.ok, false);
    assert.equal(calls, 2);
    assert.equal(dirty.isDirty("fail0"), false);
    assert.equal(dirty.isDirty("fail200"), true);
    assert.equal(dirty.dirtyKeys().length, 1);
  });

  it("does not clear a chunk key that was mutated while that chunk was in flight", async () => {
    const dirty = Sight.createDirtySync();
    const keys = [];
    const items = [];
    const versions = {};
    for (let i = 0; i < 201; i++) {
      const word = "race" + i;
      keys.push(word);
      versions[word] = 1;
      items.push({ word: word, box: 1 });
      dirty.mark(word);
    }
    const snap = { keys: keys, items: items, versions: versions, full: false };
    const result = await Sight.pushDirtyChunks(dirty, snap, async (chunk, index) => {
      if (index === 0) dirty.mark("race0");
      return { ok: true, status: 200 };
    });
    assert.equal(result.ok, true);
    assert.equal(dirty.isDirty("race0"), true);
    assert.equal(dirty.isDirty("race1"), false);
    assert.equal(dirty.isDirty("race200"), false);
  });
});

describe("sign-in prompt, token storage, and 401 fallback", () => {
  it("shows the first-open prompt once and remembers Not now", () => {
    const store = memoryStore();
    assert.equal(Sight.shouldShowSignInPrompt(store, false), true);
    Sight.dismissPrompt(store);
    assert.equal(Sight.promptDismissed(store), true);
    assert.equal(Sight.shouldShowSignInPrompt(store, false), false);
    assert.equal(Sight.syncBadgeState(false, false).label, "Sign in to sync");
  });

  it("stores the token and expiry without the passphrase", () => {
    const store = memoryStore();
    Sight.writeAuth(store, { token: "tok-1", expiresAt: "2099-01-01T00:00:00.000Z", role: "reader", passphrase: "secret" });
    const raw = store.getItem(Sight.SIGHT_AUTH_KEY);
    assert.match(raw, /tok-1/);
    assert.equal(raw.indexOf("secret"), -1);
    assert.equal(raw.indexOf("passphrase"), -1);
    const auth = Sight.readAuth(store);
    assert.equal(auth.token, "tok-1");
  });

  it("clears an expired or 401 token, falls back to local-only, and keeps dirty keys", () => {
    const store = memoryStore();
    Sight.writeAuth(store, { token: "old", expiresAt: "2000-01-01T00:00:00.000Z", role: "reader" });
    assert.equal(Sight.readAuth(store), null);
    Sight.writeAuth(store, { token: "live", expiresAt: "2099-01-01T00:00:00.000Z", role: "reader" });
    const dirty = Sight.createDirtySync();
    dirty.mark("with");
    const failed = Sight.handleAuthFailure(store, dirty);
    assert.equal(failed.signedIn, false);
    assert.equal(failed.sync.label, "Sign in to sync");
    assert.deepEqual(failed.dirtyKeys, ["with"]);
    assert.equal(store.getItem(Sight.SIGHT_AUTH_KEY), null);
  });
});

describe("dynamic sight words stay intact", () => {
  it("prepends high-priority words and uses cache fallback", () => {
    const merged = Sight.mergeDynamicSightWords(EXPECTED, {
      words: [{ word: "please", priority: 5 }],
      removed: [],
    });
    assert.equal(merged[0], "please");
    const deck = Sight.resolveSightWordsDeck(EXPECTED, { words: [{ word: "please", priority: 4 }], removed: ["with"] }, null, true);
    assert.equal(deck[0], "please");
    assert.equal(deck.indexOf("with"), -1);
  });
});

describe("page safety and wiring", () => {
  it("keeps the Cloudflare beacon immediately before </body>", () => {
    assert.ok(INDEX.includes(BEACON));
    const idx = INDEX.indexOf(BEACON);
    assert.equal(INDEX.slice(idx + BEACON.length).trim(), "</body>\n</html>");
    assert.equal(INDEX.split(BEACON).length, 2);
  });

  it("has no reset button and keeps Peek, Hear Word, and the sync pill", () => {
    assert.equal(/reset progress/i.test(INDEX), false);
    assert.equal(INDEX.toLowerCase().indexOf(">reset"), -1);
    assert.ok(INDEX.indexOf("Peek") >= 0);
    assert.ok(INDEX.indexOf("Hear Word") >= 0);
    assert.ok(INDEX.indexOf("Sign in to sync") >= 0);
    assert.ok(INDEX.indexOf("Not now") >= 0);
    assert.ok(INDEX.indexOf("Sign in to save progress") >= 0);
    assert.ok(CANVAS.indexOf("data-sight-front=\"word-only\"") >= 0);
    assert.ok(CANVAS.indexOf("Come back tomorrow for day 2/3") >= 0);
    assert.ok(CANVAS.indexOf("Needs review") >= 0);
  });

  it("uses a 10000 ms timeout, skip-empty pushes, and full push on sign-in", () => {
    assert.ok(CANVAS.indexOf("}, 10000)") >= 0);
    assert.ok(CANVAS.indexOf("pushCapyProgress(true)") >= 0);
    assert.ok(CANVAS.indexOf("pushCapyProgress(false)") >= 0);
    assert.ok(CANVAS.indexOf("SIGHT_SYNC_CHUNK = 200") >= 0);
    assert.ok(CANVAS.indexOf("start += SIGHT_SYNC_CHUNK") >= 0);
    assert.ok(INDEX.indexOf("Ce+=200") >= 0);
    assert.equal(Sight.SIGHT_SYNC_PUSH_MS, 10000);
    assert.equal(Sight.SIGHT_SYNC_CHUNK, 200);
    assert.equal(Sight.SIGHT_TOKEN_MAX_AGE, 2592000);
  });
});

describe("star awarding", () => {
  it("awards 1 star every 3 Got it answers, including hinted practice", () => {
    let s = Sight.defaultSight();
    let stars = 0;
    for (let i = 0; i < 3; i++) {
      const r = Sight.applyGotIt(s, "with", true);
      stars += r.stars;
      s = r.sight;
    }
    assert.equal(stars, 1);
  });
});
