/* Sight Words progress: unlock, streak, mastery, missed-word review, and stars.
   Used by the unit tests. The game source keeps the same rules in Capy_Math_Adventure.canvas.tsx. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SightProgress = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SIGHT_WORDS = [
    "with", "said", "was", "of", "are", "for", "you", "have", "from", "they",
    "this", "that", "what", "where", "when", "who", "why", "here", "there", "their",
    "come", "some", "done", "does", "goes", "one", "two", "four", "want", "were",
    "went", "like", "make", "little", "good", "into", "out", "down", "away", "very",
    "could", "would", "should", "because", "again", "every", "many", "other", "about", "friend",
  ];
  const SIGHT_START = 5;
  const SIGHT_MASTER_STREAK = 3;
  const SIGHT_STAR_EVERY_GOT = 3;
  const SIGHT_REVIEW_RATE = 0.2;
  const SIGHT_CACHE_KEY = "capy_sight_words_cache_v1";
  const SIGHT_WORDS_URL = "https://read.sneezypenguin.com/api/capy/sight-words";
  const SIGHT_FETCH_MS = 3000;

  let ACTIVE_SIGHT_WORDS = SIGHT_WORDS.slice();

  function normalizeWord(value) {
    return String(value == null ? "" : value).trim().toLowerCase();
  }

  function wordKey(value) {
    return typeof value === "string" && value.trim() ? value.trim() : "";
  }

  function activeSightWords() {
    return ACTIVE_SIGHT_WORDS;
  }

  function setActiveSightWords(words) {
    const next = [];
    const seen = {};
    const list = Array.isArray(words) ? words : [];
    for (let i = 0; i < list.length; i++) {
      const w = normalizeWord(list[i]);
      if (!w || seen[w]) continue;
      seen[w] = true;
      next.push(w);
    }
    ACTIVE_SIGHT_WORDS = next.length ? next : SIGHT_WORDS.slice();
    return ACTIVE_SIGHT_WORDS;
  }

  function resetActiveSightWords() {
    ACTIVE_SIGHT_WORDS = SIGHT_WORDS.slice();
    return ACTIVE_SIGHT_WORDS;
  }

  function mergeDynamicSightWords(baseWords, payload) {
    const base = Array.isArray(baseWords) && baseWords.length ? baseWords.slice() : SIGHT_WORDS.slice();
    if (!payload || typeof payload !== "object") return base.slice();
    const removed = {};
    const removedList = Array.isArray(payload.removed) ? payload.removed : [];
    for (let i = 0; i < removedList.length; i++) {
      const w = normalizeWord(removedList[i]);
      if (w) removed[w] = true;
    }
    const incoming = Array.isArray(payload.words) ? payload.words : [];
    const active = [];
    for (let i = 0; i < incoming.length; i++) {
      const item = incoming[i];
      const raw = item && typeof item === "object" ? item.word : item;
      const w = normalizeWord(raw);
      if (!w || removed[w]) continue;
      const priority = item && typeof item === "object" && typeof item.priority === "number" && isFinite(item.priority)
        ? item.priority
        : 0;
      active.push({ word: w, priority: priority, order: i });
    }
    active.sort(function (a, b) {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.order - b.order;
    });
    const out = [];
    const seen = {};
    function pushWord(word) {
      const w = normalizeWord(word);
      if (!w || removed[w] || seen[w]) return;
      seen[w] = true;
      out.push(w);
    }
    for (let i = 0; i < active.length; i++) {
      if (active[i].priority > 0) pushWord(active[i].word);
    }
    for (let i = 0; i < base.length; i++) pushWord(base[i]);
    for (let i = 0; i < active.length; i++) {
      if (active[i].priority <= 0) pushWord(active[i].word);
    }
    return out.length ? out : base.slice();
  }

  function isSightPayload(payload) {
    return Boolean(payload) && typeof payload === "object" && (Array.isArray(payload.words) || Array.isArray(payload.removed));
  }

  function readSightWordsCache(storage) {
    try {
      if (!storage || typeof storage.getItem !== "function") return null;
      const raw = storage.getItem(SIGHT_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isSightPayload(parsed) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeSightWordsCache(storage, payload) {
    try {
      if (!storage || typeof storage.setItem !== "function" || !isSightPayload(payload)) return false;
      storage.setItem(SIGHT_CACHE_KEY, JSON.stringify({
        version: payload.version || "",
        words: Array.isArray(payload.words) ? payload.words : [],
        removed: Array.isArray(payload.removed) ? payload.removed : [],
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function applyCachedOrBaseSightWords(storage) {
    const cached = readSightWordsCache(storage);
    if (cached) return setActiveSightWords(mergeDynamicSightWords(SIGHT_WORDS, cached));
    return resetActiveSightWords();
  }

  function resolveSightWordsDeck(baseWords, cachedPayload, networkPayload, networkFailed) {
    if (!networkFailed && isSightPayload(networkPayload)) {
      return mergeDynamicSightWords(baseWords, networkPayload);
    }
    if (isSightPayload(cachedPayload)) {
      return mergeDynamicSightWords(baseWords, cachedPayload);
    }
    return (Array.isArray(baseWords) && baseWords.length ? baseWords : SIGHT_WORDS).slice();
  }

  async function fetchSightWordsPayload(fetchImpl, timeoutMs) {
    const fetcher = typeof fetchImpl === "function" ? fetchImpl : (typeof fetch === "function" ? fetch : null);
    if (!fetcher) throw new Error("fetch unavailable");
    const ms = typeof timeoutMs === "number" ? timeoutMs : SIGHT_FETCH_MS;
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(function () {
      if (controller) controller.abort();
    }, ms);
    try {
      const res = await fetcher(SIGHT_WORDS_URL, controller ? { signal: controller.signal } : {});
      if (!res || !res.ok) throw new Error("bad response");
      const payload = await res.json();
      if (!isSightPayload(payload)) throw new Error("invalid json");
      return payload;
    } finally {
      clearTimeout(timer);
    }
  }

  function defaultSight() {
    return {
      unlockedCount: Math.min(SIGHT_START, Math.max(1, activeSightWords().length)),
      streak: {},
      mastered: [],
      missed: [],
      due: [],
      gotTotal: 0,
      lastWord: "",
    };
  }

  function clampUnlocked(n) {
    const deck = activeSightWords();
    const start = Math.min(SIGHT_START, Math.max(1, deck.length));
    const v = Math.floor(Number(n));
    if (!isFinite(v) || v < start) return start;
    if (v > deck.length) return deck.length;
    return v;
  }

  function knownWord(word) {
    return typeof word === "string" && activeSightWords().indexOf(word) >= 0;
  }

  function savedWord(word) {
    return Boolean(wordKey(word));
  }

  function normalizeSight(raw) {
    const base = defaultSight();
    if (!raw || typeof raw !== "object") return base;
    base.unlockedCount = clampUnlocked(raw.unlockedCount);
    const unlocked = activeSightWords().slice(0, base.unlockedCount);
    if (raw.streak && typeof raw.streak === "object") {
      const keys = Object.keys(raw.streak);
      for (let i = 0; i < keys.length; i++) {
        const w = keys[i];
        const n = raw.streak[w];
        if (savedWord(w) && typeof n === "number" && isFinite(n) && n > 0) {
          base.streak[w] = Math.max(0, Math.min(SIGHT_MASTER_STREAK, Math.floor(n)));
        }
      }
    }
    if (Array.isArray(raw.mastered)) {
      for (let i = 0; i < raw.mastered.length; i++) {
        const w = raw.mastered[i];
        if (savedWord(w) && base.mastered.indexOf(w) < 0) base.mastered.push(w);
      }
    }
    if (Array.isArray(raw.missed)) {
      for (let i = 0; i < raw.missed.length; i++) {
        const w = raw.missed[i];
        if (savedWord(w) && base.missed.indexOf(w) < 0) base.missed.push(w);
      }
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
    return base;
  }

  function unlockedWords(sight) {
    return activeSightWords().slice(0, clampUnlocked(sight.unlockedCount));
  }

  function isMastered(sight, word) {
    return sight.mastered.indexOf(word) >= 0;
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
    const unlocked = unlockedWords(sight);
    const active = unlocked.filter(function (w) { return !isMastered(sight, w); });
    const mastered = unlocked.filter(function (w) { return isMastered(sight, w); });
    const last = sight.lastWord || "";
    const dueNow = [];
    for (let i = 0; i < sight.due.length; i++) {
      const d = sight.due[i];
      if (d.wait <= 0 && unlocked.indexOf(d.word) >= 0 && dueNow.indexOf(d.word) < 0) dueNow.push(d.word);
    }
    if (dueNow.length) {
      const duePick = dueNow.filter(function (w) { return w !== last; });
      if (duePick.length) return pickFrom(duePick, rnd);
      if (unlocked.length === 1) return last;
    }
    const roll = typeof rnd === "function" ? rnd() : Math.random();
    if (mastered.length && active.length && roll < SIGHT_REVIEW_RATE) {
      return pickFrom(withoutLast(mastered, last), rnd);
    }
    const missedActive = active.filter(function (w) { return sight.missed.indexOf(w) >= 0 && w !== last; });
    const pool = missedActive.length ? missedActive : (active.length ? active : unlocked);
    return pickFrom(withoutLast(pool, last), rnd);
  }

  function applyGotIt(sight, word) {
    const next = normalizeSight(sight);
    if (!knownWord(word) || unlockedWords(next).indexOf(word) < 0) {
      return { sight: next, stars: 0, masteredNow: false, newWord: "", note: "", speak: "" };
    }
    const streak = (next.streak[word] || 0) + 1;
    next.streak[word] = Math.min(SIGHT_MASTER_STREAK, streak);
    next.gotTotal += 1;
    next.missed = next.missed.filter(function (w) { return w !== word; });
    next.due = next.due.filter(function (d) { return d.word !== word; });
    let stars = 0;
    let note = "✓ Got it!";
    let speak = "Got it!";
    if (next.gotTotal % SIGHT_STAR_EVERY_GOT === 0) {
      stars += 1;
      note += " ⭐ Star!";
      speak += " You got a star!";
    }
    let masteredNow = false;
    let newWord = "";
    const deck = activeSightWords();
    if (streak >= SIGHT_MASTER_STREAK && next.mastered.indexOf(word) < 0) {
      next.mastered.push(word);
      masteredNow = true;
      stars += 1;
      note += " ★ Mastered " + word + "! ⭐ Bonus star!";
      speak += " Mastered! Bonus star!";
      if (next.unlockedCount < deck.length) {
        next.unlockedCount += 1;
        newWord = deck[next.unlockedCount - 1];
        note += " New word unlocked: " + newWord + "!";
        speak += " New word unlocked: " + newWord + "!";
      }
    }
    return { sight: next, stars: stars, masteredNow: masteredNow, newWord: newWord, note: note, speak: speak };
  }

  function applyTryAgain(sight, word, rnd) {
    const next = normalizeSight(sight);
    if (!knownWord(word) || unlockedWords(next).indexOf(word) < 0) {
      return { sight: next, speak: word || "" };
    }
    next.streak[word] = 0;
    if (next.missed.indexOf(word) < 0) next.missed.push(word);
    const wait = (typeof rnd === "function" ? rnd() : Math.random()) < 0.5 ? 1 : 2;
    next.due = next.due.filter(function (d) { return d.word !== word; });
    next.due.push({ word: word, wait: wait });
    return { sight: next, speak: word };
  }

  function markShown(sight, word) {
    const next = normalizeSight(sight);
    next.due = tickDue(next.due).filter(function (d) { return d.word !== word; });
    next.lastWord = word;
    return next;
  }

  function sightSummary(sight) {
    const s = normalizeSight(sight);
    return {
      unlocked: s.unlockedCount,
      mastered: s.mastered.length,
      total: activeSightWords().length,
    };
  }

  return {
    SIGHT_WORDS: SIGHT_WORDS,
    SIGHT_START: SIGHT_START,
    SIGHT_MASTER_STREAK: SIGHT_MASTER_STREAK,
    SIGHT_STAR_EVERY_GOT: SIGHT_STAR_EVERY_GOT,
    SIGHT_REVIEW_RATE: SIGHT_REVIEW_RATE,
    SIGHT_CACHE_KEY: SIGHT_CACHE_KEY,
    SIGHT_WORDS_URL: SIGHT_WORDS_URL,
    SIGHT_FETCH_MS: SIGHT_FETCH_MS,
    defaultSight: defaultSight,
    normalizeSight: normalizeSight,
    unlockedWords: unlockedWords,
    pickSightWord: pickSightWord,
    applyGotIt: applyGotIt,
    applyTryAgain: applyTryAgain,
    markShown: markShown,
    sightSummary: sightSummary,
    mergeDynamicSightWords: mergeDynamicSightWords,
    activeSightWords: activeSightWords,
    setActiveSightWords: setActiveSightWords,
    resetActiveSightWords: resetActiveSightWords,
    readSightWordsCache: readSightWordsCache,
    writeSightWordsCache: writeSightWordsCache,
    applyCachedOrBaseSightWords: applyCachedOrBaseSightWords,
    resolveSightWordsDeck: resolveSightWordsDeck,
    fetchSightWordsPayload: fetchSightWordsPayload,
  };
});
