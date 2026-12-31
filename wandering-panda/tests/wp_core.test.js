const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const WP = require("../wp_core.js");

beforeEach(() => {
  WP.setClock(() => "2026-12-26");
});

afterEach(() => {
  WP.resetClock();
});

describe("built-in deck integrity", () => {
  it("has 5 cities and at least 10 words each", () => {
    const deck = WP.builtinDeck();
    assert.equal(WP.CITIES.length, 5);
    assert.deepEqual(WP.CITY_IDS, ["beijing", "shanghai", "chengdu", "xian", "rail-family"]);
    assert.ok(deck.words.length >= 50);
    for (const city of WP.CITIES) {
      const words = deck.words.filter((w) => w.city === city.id);
      assert.ok(words.length >= 10, city.id + " needs 10+ words");
    }
  });

  it("keeps hanzi unique and pinyin/english filled", () => {
    const seen = new Set();
    for (const w of WP.BUILTIN_WORDS) {
      assert.ok(w.hanzi && w.pinyin && w.english, "incomplete word " + w.hanzi);
      assert.equal(seen.has(w.hanzi), false, "duplicate hanzi " + w.hanzi);
      seen.add(w.hanzi);
      assert.match(w.pinyin, /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜaeiou]/i);
    }
  });

  it("gives every city Read snippets and Listen clips", () => {
    for (const city of WP.CITIES) {
      const snippets = WP.snippetsFor(city.id);
      const clips = WP.clipsFor(city.id);
      assert.ok(snippets.length >= 2 && snippets.length <= 3, city.id + " snippets");
      assert.ok(clips.length >= 3 && clips.length <= 4, city.id + " clips");
      for (const sn of snippets) {
        assert.ok(sn.lines.length >= 4 && sn.lines.length <= 6, sn.id + " line count");
        for (const line of sn.lines) {
          assert.ok(Array.isArray(line) && line.length > 0);
          for (const tok of line) {
            assert.equal(typeof tok.hanzi, "string");
            if (!tok.punct) {
              assert.ok(tok.pinyin);
              assert.ok(tok.english);
            }
          }
        }
      }
      for (const clip of clips) {
        assert.ok(clip.spoken);
        assert.ok(clip.transcript && clip.transcript.hanzi && clip.transcript.pinyin && clip.transcript.english);
        assert.ok(clip.choices || clip.selfCheck);
      }
    }
    assert.ok(WP.READ_SNIPPETS.length >= 10 && WP.READ_SNIPPETS.length <= 15);
    assert.ok(WP.LISTEN_CLIPS.length >= 15 && WP.LISTEN_CLIPS.length <= 20);
  });
});

describe("cold vs peeked Got it", () => {
  const word = { hanzi: "护照", city: "beijing" };

  it("adds today only on a cold Got it, once per local calendar day", () => {
    let p = WP.emptyProgress();
    let r = WP.rateCard(p, word, "got_it", false);
    assert.deepEqual(r.item.correct_days, ["2026-12-26"]);
    assert.equal(r.item.got_it_count, 1);
    assert.equal(r.countedDay, true);
    r = WP.rateCard(r.progress, word, "got_it", false);
    assert.deepEqual(r.item.correct_days, ["2026-12-26"]);
    assert.equal(r.item.got_it_count, 2);
    assert.equal(r.countedDay, false);
    assert.match(r.note, /Counted for today/);
  });

  it("does not add a day when Peek was used, but still counts got_it", () => {
    let r = WP.rateCard(WP.emptyProgress(), word, "got_it", true);
    assert.deepEqual(r.item.correct_days, []);
    assert.equal(r.item.got_it_count, 1);
    assert.match(r.note, /without Peek/);
  });

  it("masters a word after cold Got it on 3 separate local days", () => {
    let p = WP.emptyProgress();
    WP.setClock(() => "2026-12-24");
    p = WP.rateCard(p, word, "got_it", false).progress;
    WP.setClock(() => "2026-12-25");
    p = WP.rateCard(p, word, "got_it", false).progress;
    WP.setClock(() => "2026-12-26");
    const r = WP.rateCard(p, word, "got_it", false);
    assert.equal(r.item.correct_days.length, 3);
    assert.equal(WP.isMastered(r.item), true);
    assert.match(WP.masteryLabel(r.item), /■ ■ ■/);
    assert.match(WP.masteryLabel(r.item), /Mastered/);
  });

  it("resets peeked=false on a fresh card state", () => {
    const peek = WP.freshPeekState();
    assert.equal(peek.peeked, false);
  });
});

describe("Shaky, Missed, and Weak Words", () => {
  it("tracks shaky and missed counts and requeues misses", () => {
    let p = WP.emptyProgress();
    let r = WP.rateCard(p, { hanzi: "尾号", city: "shanghai" }, "shaky", false);
    assert.equal(r.item.shaky_count, 1);
    r = WP.rateCard(r.progress, { hanzi: "押金", city: "beijing" }, "missed", false);
    assert.equal(r.item.missed_count, 1);
    assert.equal(r.requeue, true);
  });

  it("sorts Weak Words with missed first, then shaky, then read taps", () => {
    let p = WP.emptyProgress();
    p = WP.rateCard(p, { hanzi: "菜单", city: "chengdu" }, "shaky", false).progress;
    p = WP.addWeakFromRead(p, { hanzi: "扫码", city: "shanghai" }).progress;
    p = WP.rateCard(p, { hanzi: "晚点", city: "rail-family" }, "missed", false).progress;
    p = WP.rateCard(p, { hanzi: "晚点", city: "rail-family" }, "missed", false).progress;
    const weak = WP.weakWords(p, WP.BUILTIN_WORDS);
    assert.equal(weak[0].word.hanzi, "晚点");
    assert.equal(weak[1].word.hanzi, "菜单");
    assert.equal(weak[2].word.hanzi, "扫码");
  });

  it("counts Read-only taps such as 您好 in Weak Words", () => {
    const p = WP.addWeakFromRead(WP.emptyProgress(), { hanzi: "您好", city: "shanghai" }).progress;
    const weak = WP.weakWords(p, WP.catalogWords(WP.builtinDeck()));
    assert.equal(weak.some((row) => row.word.hanzi === "您好"), true);
  });
});

describe("Read taps and Listen replays", () => {
  it("increments read_taps when a word is added from Read", () => {
    const r = WP.addWeakFromRead(WP.emptyProgress(), { hanzi: "点餐", city: "chengdu" });
    assert.equal(r.item.read_taps, 1);
    assert.equal(WP.isWeakItem(r.item), true);
  });

  it("increments listen_replays", () => {
    const r = WP.addListenReplay(WP.emptyProgress(), { hanzi: "尾号", city: "shanghai" });
    assert.equal(r.item.listen_replays, 1);
  });
});

describe("deck merge", () => {
  it("drops removed tombstones, prepends high-priority additions, and overrides by hanzi", () => {
    const merged = WP.mergeDeck(WP.builtinDeck(), {
      words: [
        { hanzi: "护照", removed: true },
        { hanzi: "地铁", pinyin: "dìtiě", english: "metro (city rail)", city: "shanghai" },
        { hanzi: "网约车", pinyin: "wǎngyuēchē", english: "ride-hailing car", city: "shanghai", priority: 9 },
        { hanzi: "打包袋", pinyin: "dǎbāodài", english: "takeaway bag", city: "chengdu" },
      ],
    });
    assert.equal(merged.words.some((w) => w.hanzi === "护照"), false);
    assert.equal(merged.words[0].hanzi, "网约车");
    const metro = merged.words.find((w) => w.hanzi === "地铁");
    assert.equal(metro.english, "metro (city rail)");
    assert.equal(merged.words.some((w) => w.hanzi === "打包袋"), true);
    const hanzi = merged.words.map((w) => w.hanzi);
    assert.equal(new Set(hanzi).size, hanzi.length);
  });

  it("accepts the live deck shape with words and a removed hanzi list", () => {
    const merged = WP.mergeDeck(WP.builtinDeck(), {
      version: "2026-12-26T00:00:00.000Z",
      words: [{ hanzi: "山", pinyin: "shān", english: "mountain", city: "custom", priority: 3 }],
      removed: ["护照"],
    });
    assert.equal(merged.words.some((w) => w.hanzi === "护照"), false);
    assert.equal(merged.words[0].hanzi, "山");
    assert.equal(merged.words.some((w) => w.hanzi === "山" && w.city === "custom"), true);
  });

  it("falls back to cache, then the built-in deck, when offline", () => {
    const cache = { words: [{ hanzi: "出租车", pinyin: "chūzūchē", english: "taxi", city: "shanghai", priority: 3 }] };
    const fromCache = WP.resolveDeck(WP.builtinDeck(), cache, null);
    assert.equal(fromCache.words[0].hanzi, "出租车");
    const builtin = WP.resolveDeck(WP.builtinDeck(), null, null);
    assert.equal(builtin.words.some((w) => w.hanzi === "护照"), true);
    assert.equal(builtin.words.some((w) => w.hanzi === "出租车"), false);
  });
});

describe("progress merge", () => {
  it("unions correct_days and takes Math.max of counters", () => {
    const local = {
      items: {
        护照: {
          hanzi: "护照",
          city: "beijing",
          correct_days: ["2026-12-24"],
          got_it_count: 2,
          shaky_count: 1,
          missed_count: 0,
          read_taps: 3,
          listen_replays: 1,
          last_seen_at: "2026-12-24T10:00:00.000Z",
        },
      },
    };
    const remote = {
      items: [
        {
          hanzi: "护照",
          city: "beijing",
          correct_days: ["2026-12-25", "2026-12-24"],
          got_it_count: 1,
          shaky_count: 4,
          missed_count: 2,
          read_taps: 1,
          listen_replays: 5,
          last_seen_at: "2026-12-25T08:00:00.000Z",
        },
      ],
    };
    const merged = WP.mergeProgress(local, remote);
    const fromApi = WP.mergeProgress(local, { progress: { 护照: remote.items[0] } });
    assert.equal(fromApi.items["护照"].got_it_count, 2);
    assert.deepEqual(fromApi.items["护照"].correct_days, ["2026-12-24", "2026-12-25"]);
    const item = merged.items["护照"];
    assert.deepEqual(item.correct_days, ["2026-12-24", "2026-12-25"]);
    assert.equal(item.got_it_count, 2);
    assert.equal(item.shaky_count, 4);
    assert.equal(item.missed_count, 2);
    assert.equal(item.read_taps, 3);
    assert.equal(item.listen_replays, 5);
    assert.equal(item.last_seen_at, "2026-12-25T08:00:00.000Z");
  });

  it("keeps a removed day out when a stale device still has it", () => {
    const local = {
      items: {
        护照: {
          hanzi: "护照",
          correct_days: ["2026-12-24", "2026-12-25"],
          removed_days: ["2026-12-26"],
          demoted_on: ["2026-12-27"],
        },
      },
    };
    const remote = {
      items: {
        护照: {
          hanzi: "护照",
          correct_days: ["2026-12-24", "2026-12-25", "2026-12-26"],
        },
      },
    };
    const merged = WP.mergeProgress(local, remote);
    assert.deepEqual(merged.items["护照"].correct_days, ["2026-12-24", "2026-12-25"]);
    assert.equal(WP.isMastered(merged.items["护照"]), false);
  });
});

describe("demotion of mastered words", () => {
  const word = { hanzi: "护照", city: "beijing" };

  function master(progress) {
    WP.setClock(() => "2026-12-24");
    let p = WP.rateCard(progress, word, "got_it", false).progress;
    WP.setClock(() => "2026-12-25");
    p = WP.rateCard(p, word, "got_it", false).progress;
    WP.setClock(() => "2026-12-26");
    return WP.rateCard(p, word, "got_it", false).progress;
  }

  it("removes the most recent correct day on Missed and labels Needs review", () => {
    let p = master(WP.emptyProgress());
    WP.setClock(() => "2026-12-27");
    const r = WP.rateCard(p, word, "missed", false);
    assert.equal(r.demoted, true);
    assert.deepEqual(r.item.correct_days, ["2026-12-24", "2026-12-25"]);
    assert.deepEqual(r.item.removed_days, ["2026-12-26"]);
    assert.equal(WP.isMastered(r.item), false);
    assert.match(WP.masteryLabel(r.item), /■ ■ □/);
    assert.match(WP.masteryLabel(r.item), /Needs review/);
  });

  it("does not demote on Shaky, and demotes at most once per local day", () => {
    let p = master(WP.emptyProgress());
    WP.setClock(() => "2026-12-27");
    const shaky = WP.rateCard(p, word, "shaky", false);
    assert.equal(WP.isMastered(shaky.item), true);
    const first = WP.rateCard(p, word, "missed", false);
    const second = WP.rateCard(first.progress, word, "missed", false);
    assert.equal(second.item.correct_days.length, 2);
    assert.equal(second.item.removed_days.length, 1);
  });

  it("re-masters only on a later date that is not the removed day or demotion day", () => {
    let p = master(WP.emptyProgress());
    WP.setClock(() => "2026-12-27");
    p = WP.rateCard(p, word, "missed", false).progress;
    const same = WP.rateCard(p, word, "got_it", false);
    assert.equal(same.countedDay, false);
    assert.equal(WP.isMastered(same.item), false);
    WP.setClock(() => "2026-12-28");
    const later = WP.rateCard(same.progress, word, "got_it", false);
    assert.equal(later.countedDay, true);
    assert.equal(WP.isMastered(later.item), true);
  });
});
