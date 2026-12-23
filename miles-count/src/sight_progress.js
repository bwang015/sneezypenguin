/* Sight Words v2 progress: 50-word deck, word-only cards, Peek/Hear hints,
   cross-day Leitner boxes, retry queue, and v1 -> v2 migration.
   Used by the unit tests. The game source keeps the same rules in Miles_Vroom_Count.canvas.tsx. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SightProgress = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SIGHT_WORDS = [
    "go", "up", "no", "yes", "car", "bus", "dog", "cat", "big", "ball",
    "sun", "hat", "cup", "bed", "mom", "dad", "bug", "run", "hop", "stop",
    "I", "me", "my", "we", "in", "on", "it", "is", "to", "at",
    "see", "can", "play", "jump", "red", "a", "the", "and", "for", "you",
    "one", "two", "not", "look", "come", "down", "here", "said", "little", "away",
  ];
  const SIGHT_START = 3;
  const SIGHT_DECK_VERSION = 2;
  const SIGHT_MASTER_BOX = 3;
  const SIGHT_STAR_EVERY_GOT = 3;
  const SIGHT_REVIEW_RATE = 0.3;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* Built-in cues only (emoji or a short labeled phrase). No external images.
     "red" uses an apple plus the word RED so color is never the only cue. */
  const SIGHT_CUES = {
    go: { emoji: "🟢", label: "go — start moving" },
    up: { emoji: "⬆️", label: "up — arrow pointing up" },
    no: { emoji: "🙅", label: "no — stop gesture" },
    yes: { emoji: "👍", label: "yes — thumbs up" },
    car: { emoji: "🚗", label: "car" },
    bus: { emoji: "🚌", label: "bus" },
    dog: { emoji: "🐶", label: "dog" },
    cat: { emoji: "🐱", label: "cat" },
    big: { emoji: "🐘", label: "big elephant" },
    ball: { emoji: "⚽", label: "ball" },
    sun: { emoji: "☀️", label: "sun" },
    hat: { emoji: "🎩", label: "hat" },
    cup: { emoji: "🥤", label: "cup" },
    bed: { emoji: "🛏️", label: "bed" },
    mom: { emoji: "👩", label: "mom" },
    dad: { emoji: "👨", label: "dad" },
    bug: { emoji: "🐛", label: "bug" },
    run: { emoji: "🏃", label: "run" },
    hop: { emoji: "🐰", label: "hop" },
    stop: { emoji: "🛑", label: "stop sign" },
    I: { emoji: "🙋", label: "I — pointing to myself" },
    me: { emoji: "👤", label: "me" },
    my: { emoji: "🤲", label: "my — holding something" },
    we: { emoji: "👫", label: "we — two people" },
    in: { emoji: "📥", label: "in — going into a box" },
    on: { emoji: "🔛", label: "on — sitting on top" },
    it: { emoji: "👉", label: "it — pointing at a thing" },
    is: { emoji: "🟰", label: "is" },
    to: { emoji: "➡️", label: "to — going toward" },
    at: { emoji: "📍", label: "at — a place" },
    see: { emoji: "👀", label: "see — looking" },
    can: { emoji: "💪", label: "can — able to" },
    play: { emoji: "🧸", label: "play" },
    jump: { emoji: "🦘", label: "jump" },
    red: { emoji: "🍎", label: "apple — the word RED" },
    a: { emoji: "1️⃣", label: "a — one thing" },
    the: { emoji: "📌", label: "the — that one" },
    and: { emoji: "➕", label: "and — plus" },
    for: { emoji: "🎁", label: "for — a gift for someone" },
    you: { emoji: "👉", label: "you — pointing to a friend" },
    one: { emoji: "1️⃣", label: "one" },
    two: { emoji: "2️⃣", label: "two" },
    not: { emoji: "🚫", label: "not" },
    look: { emoji: "👀", label: "look" },
    come: { emoji: "🤗", label: "come here" },
    down: { emoji: "⬇️", label: "down — arrow pointing down" },
    here: { emoji: "📍", label: "here" },
    said: { emoji: "💬", label: "said — speaking" },
    little: { emoji: "🐭", label: "little mouse" },
    away: { emoji: "👋", label: "away — going away" },
  };

  let clockProvider = function () { return new Date(); };

  function setClock(fn) {
    clockProvider = typeof fn === "function" ? fn : function () { return new Date(); };
  }

  function resetClock() {
    clockProvider = function () { return new Date(); };
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function localToday() {
    const v = clockProvider();
    if (typeof v === "string" && DAY_RE.test(v)) return v;
    const d = v instanceof Date ? v : new Date(v);
    if (!(d instanceof Date) || isNaN(d.getTime())) {
      const now = new Date();
      return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
    }
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function emptyWordRec() {
    return { box: 0, lastColdDay: "", lastReviewedDay: "" };
  }

  function defaultSight() {
    return {
      deckVersion: SIGHT_DECK_VERSION,
      unlockedCount: SIGHT_START,
      words: {},
      due: [],
      gotTotal: 0,
      lastWord: "",
      mastered: [],
    };
  }

  function clampUnlocked(n) {
    const v = Math.floor(Number(n));
    if (!isFinite(v) || v < SIGHT_START) return SIGHT_START;
    if (v > SIGHT_WORDS.length) return SIGHT_WORDS.length;
    return v;
  }

  function knownWord(word) {
    return typeof word === "string" && SIGHT_WORDS.indexOf(word) >= 0;
  }

  function isDay(s) {
    return typeof s === "string" && (s === "" || DAY_RE.test(s));
  }

  function needsMigration(raw) {
    if (!raw || typeof raw !== "object") return true;
    return raw.deckVersion !== SIGHT_DECK_VERSION;
  }

  function wordRec(sight, word) {
    const rec = sight.words && sight.words[word];
    if (!rec || typeof rec !== "object") return emptyWordRec();
    return {
      box: typeof rec.box === "number" ? rec.box : 0,
      lastColdDay: typeof rec.lastColdDay === "string" ? rec.lastColdDay : "",
      lastReviewedDay: typeof rec.lastReviewedDay === "string" ? rec.lastReviewedDay : "",
    };
  }

  function setWordRec(sight, word, rec) {
    sight.words[word] = {
      box: Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(rec.box || 0))),
      lastColdDay: isDay(rec.lastColdDay) ? rec.lastColdDay : "",
      lastReviewedDay: isDay(rec.lastReviewedDay) ? rec.lastReviewedDay : "",
    };
  }

  function refreshMastered(sight) {
    const unlocked = SIGHT_WORDS.slice(0, clampUnlocked(sight.unlockedCount));
    const mastered = [];
    for (let i = 0; i < unlocked.length; i++) {
      const w = unlocked[i];
      if (wordRec(sight, w).box >= SIGHT_MASTER_BOX) mastered.push(w);
    }
    sight.mastered = mastered;
    return sight;
  }

  function normalizeSight(raw) {
    if (needsMigration(raw)) return defaultSight();
    const base = defaultSight();
    base.unlockedCount = clampUnlocked(raw.unlockedCount);
    const unlocked = SIGHT_WORDS.slice(0, base.unlockedCount);
    const srcWords = raw.words && typeof raw.words === "object" ? raw.words : {};
    for (let i = 0; i < unlocked.length; i++) {
      const w = unlocked[i];
      const rec = srcWords[w];
      if (!rec || typeof rec !== "object") continue;
      const box = typeof rec.box === "number" && isFinite(rec.box) ? Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(rec.box))) : 0;
      setWordRec(base, w, {
        box: box,
        lastColdDay: isDay(rec.lastColdDay) ? rec.lastColdDay : "",
        lastReviewedDay: isDay(rec.lastReviewedDay) ? rec.lastReviewedDay : "",
      });
    }
    if (Array.isArray(raw.due)) {
      for (let i = 0; i < raw.due.length; i++) {
        const d = raw.due[i];
        if (!d || typeof d !== "object") continue;
        if (!knownWord(d.word) || unlocked.indexOf(d.word) < 0) continue;
        const wait = typeof d.wait === "number" && isFinite(d.wait) ? Math.max(0, Math.min(3, Math.floor(d.wait))) : 1;
        base.due.push({ word: d.word, wait: wait });
      }
    }
    if (typeof raw.gotTotal === "number" && isFinite(raw.gotTotal) && raw.gotTotal >= 0) {
      base.gotTotal = Math.floor(raw.gotTotal);
    }
    if (knownWord(raw.lastWord) && unlocked.indexOf(raw.lastWord) >= 0) base.lastWord = raw.lastWord;
    return refreshMastered(base);
  }

  function migrateGameSave(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const out = {};
    const keys = Object.keys(src);
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] === "sight") continue;
      out[keys[i]] = src[keys[i]];
    }
    if (typeof src.stars === "number" && isFinite(src.stars) && src.stars >= 0) out.stars = Math.floor(src.stars);
    out.sight = normalizeSight(src.sight);
    return out;
  }

  function unlockedWords(sight) {
    return SIGHT_WORDS.slice(0, clampUnlocked(sight.unlockedCount));
  }

  function isMastered(sight, word) {
    return wordRec(sight, word).box >= SIGHT_MASTER_BOX;
  }

  function tickDue(due) {
    const out = [];
    for (let i = 0; i < due.length; i++) {
      out.push({ word: due[i].word, wait: Math.max(0, due[i].wait - 1) });
    }
    return out;
  }

  function withoutLast(list, last) {
    const filtered = list.filter(function (w) { return w !== last; });
    return filtered.length ? filtered : list;
  }

  function pickFrom(list, rnd) {
    if (!list.length) return "";
    const i = Math.floor((typeof rnd === "function" ? rnd() : Math.random()) * list.length);
    return list[Math.max(0, Math.min(list.length - 1, i))];
  }

  function pickSightWord(sight, rnd) {
    const s = normalizeSight(sight);
    const today = localToday();
    const unlocked = unlockedWords(s);
    const last = s.lastWord || "";
    const dueNow = [];
    for (let i = 0; i < s.due.length; i++) {
      const d = s.due[i];
      if (d.wait <= 0 && unlocked.indexOf(d.word) >= 0 && dueNow.indexOf(d.word) < 0) dueNow.push(d.word);
    }
    if (dueNow.length) {
      const duePick = dueNow.filter(function (w) { return w !== last; });
      if (duePick.length) return pickFrom(duePick, rnd);
      if (unlocked.length === 1) return last;
    }
    const mastered = unlocked.filter(function (w) { return isMastered(s, w); });
    const learning = unlocked.filter(function (w) { return !isMastered(s, w); });
    const coldDue = learning.filter(function (w) { return wordRec(s, w).lastColdDay !== today; });
    const roll = typeof rnd === "function" ? rnd() : Math.random();
    if (mastered.length && (learning.length || coldDue.length) && roll < SIGHT_REVIEW_RATE) {
      const warm = mastered.filter(function (w) { return wordRec(s, w).lastReviewedDay !== today; });
      const pool = warm.length ? warm : mastered;
      return pickFrom(withoutLast(pool, last), rnd);
    }
    if (coldDue.length) return pickFrom(withoutLast(coldDue, last), rnd);
    if (learning.length) return pickFrom(withoutLast(learning, last), rnd);
    return pickFrom(withoutLast(unlocked, last), rnd);
  }

  function dayProgressLabel(box) {
    const n = Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(Number(box) || 0)));
    const shapes = [0, 1, 2].map(function (i) { return i < n ? "■" : "□"; }).join(" ");
    if (n >= SIGHT_MASTER_BOX) return shapes + "  3/3 days · Mastered";
    return shapes + "  " + n + "/3 days";
  }

  function cueFor(word) {
    const cue = SIGHT_CUES[word];
    if (cue) return { emoji: cue.emoji, label: cue.label };
    return { emoji: "🔤", label: String(word || "") };
  }

  function freshHintState() {
    return { hintUsed: false, peekOpen: false };
  }

  function markHintUsed() {
    return { hintUsed: true, peekOpen: true };
  }

  function sameDayNote(box) {
    if (box >= SIGHT_MASTER_BOX) return "Already counted today!";
    if (box === 2) return "Come back tomorrow for day 3/3";
    if (box === 1) return "Come back tomorrow for day 2/3";
    return "Come back tomorrow for day 1/3";
  }

  function applyGotIt(sight, word, hintUsed) {
    const next = normalizeSight(sight);
    if (!knownWord(word) || unlockedWords(next).indexOf(word) < 0) {
      return { sight: next, stars: 0, masteredNow: false, newWord: "", note: "", speak: "", advanced: false };
    }
    const today = localToday();
    const rec = wordRec(next, word);
    rec.lastReviewedDay = today;
    next.gotTotal += 1;
    next.due = next.due.filter(function (d) { return d.word !== word; });
    let stars = 0;
    let note = "✓ Got it!";
    let speak = "Got it!";
    let advanced = false;
    let masteredNow = false;
    let newWord = "";
    const hinted = hintUsed === true;
    if (hinted) {
      note += " Nice practice! Try it without Peek next time";
      speak += " Nice practice! Try it without Peek next time.";
    } else if (rec.lastColdDay !== today) {
      const prev = rec.box;
      rec.box = Math.min(3, rec.box + 1);
      rec.lastColdDay = today;
      advanced = rec.box > prev;
      if (prev < SIGHT_MASTER_BOX && rec.box >= SIGHT_MASTER_BOX) {
        masteredNow = true;
        stars += 1;
        note += " ★ Mastered " + word + "! ⭐ Bonus star!";
        speak += " Mastered! Bonus star!";
        if (next.unlockedCount < SIGHT_WORDS.length) {
          next.unlockedCount += 1;
          newWord = SIGHT_WORDS[next.unlockedCount - 1];
          note += " New word unlocked: " + newWord + "!";
          speak += " New word unlocked: " + newWord + "!";
        }
      } else if (rec.box < SIGHT_MASTER_BOX) {
        note += " " + dayProgressLabel(rec.box);
      }
    } else {
      note += " " + sameDayNote(rec.box);
      speak += " " + sameDayNote(rec.box);
    }
    setWordRec(next, word, rec);
    if (next.gotTotal % SIGHT_STAR_EVERY_GOT === 0) {
      stars += 1;
      note += " ⭐ Star!";
      speak += " You got a star!";
    }
    refreshMastered(next);
    return { sight: next, stars: stars, masteredNow: masteredNow, newWord: newWord, note: note, speak: speak, advanced: advanced };
  }

  function applyTryAgain(sight, word, rnd) {
    const next = normalizeSight(sight);
    if (!knownWord(word) || unlockedWords(next).indexOf(word) < 0) {
      return { sight: next, speak: word || "" };
    }
    const rec = wordRec(next, word);
    rec.box = 0;
    rec.lastColdDay = "";
    rec.lastReviewedDay = localToday();
    setWordRec(next, word, rec);
    const wait = (typeof rnd === "function" ? rnd() : Math.random()) < 0.5 ? 1 : 2;
    next.due = next.due.filter(function (d) { return d.word !== word; });
    next.due.push({ word: word, wait: wait });
    refreshMastered(next);
    return { sight: next, speak: word };
  }

  function markShown(sight, word) {
    const next = normalizeSight(sight);
    next.due = tickDue(next.due).filter(function (d) { return d.word !== word; });
    next.lastWord = word;
    if (knownWord(word) && unlockedWords(next).indexOf(word) >= 0) {
      const rec = wordRec(next, word);
      rec.lastReviewedDay = localToday();
      setWordRec(next, word, rec);
    }
    return refreshMastered(next);
  }

  function sightSummary(sight) {
    const s = normalizeSight(sight);
    return {
      unlocked: s.unlockedCount,
      mastered: s.mastered.length,
      total: SIGHT_WORDS.length,
      deckVersion: s.deckVersion,
    };
  }

  return {
    SIGHT_WORDS: SIGHT_WORDS,
    SIGHT_START: SIGHT_START,
    SIGHT_DECK_VERSION: SIGHT_DECK_VERSION,
    SIGHT_MASTER_BOX: SIGHT_MASTER_BOX,
    SIGHT_STAR_EVERY_GOT: SIGHT_STAR_EVERY_GOT,
    SIGHT_REVIEW_RATE: SIGHT_REVIEW_RATE,
    SIGHT_CUES: SIGHT_CUES,
    setClock: setClock,
    resetClock: resetClock,
    localToday: localToday,
    defaultSight: defaultSight,
    normalizeSight: normalizeSight,
    migrateGameSave: migrateGameSave,
    needsMigration: needsMigration,
    unlockedWords: unlockedWords,
    wordRec: wordRec,
    pickSightWord: pickSightWord,
    applyGotIt: applyGotIt,
    applyTryAgain: applyTryAgain,
    markShown: markShown,
    sightSummary: sightSummary,
    dayProgressLabel: dayProgressLabel,
    cueFor: cueFor,
    freshHintState: freshHintState,
    markHintUsed: markHintUsed,
    isMastered: isMastered,
  };
});
