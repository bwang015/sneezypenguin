/* Sight Words v3 progress: 3-day Leitner boxes, cold checks, demotion of mastered
   words, v2 -> v3 migration, D1 deck merge/cache, and dirty-key sync helpers.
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
  const SIGHT_MASTER_BOX = 3;
  const SIGHT_DECK_VERSION = 3;
  const SIGHT_STAR_EVERY_GOT = 3;
  const SIGHT_REVIEW_RATE = 0.2;
  const SIGHT_CACHE_KEY = "capy_sight_words_cache_v1";
  const SIGHT_WORDS_URL = "https://read.sneezypenguin.com/api/capy/sight-words";
  const SIGHT_FETCH_MS = 3000;
  const SIGHT_AUTH_KEY = "capy_auth_token_v1";
  const SIGHT_PROMPT_KEY = "capy_sight_signin_prompt_v1";
  const SIGHT_API_BASE = "https://read.sneezypenguin.com";
  const SIGHT_SYNC_PUSH_MS = 10000;
  /* Stay at or below the reading-platform Capy progress item limit (200). */
  const SIGHT_SYNC_CHUNK = 200;
  /* Token lifetime matches SESSION_MAX_AGE (2592000s / 30 days), the same max-age
     used by /api/wp/auth and the reading-platform session cookie. */
  const SIGHT_TOKEN_MAX_AGE = 2592000;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

  let ACTIVE_SIGHT_WORDS = SIGHT_WORDS.slice();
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

  function nowIso() {
    const v = clockProvider();
    if (typeof v === "string" && DAY_RE.test(v)) return v + "T12:00:00.000Z";
    const d = v instanceof Date ? v : new Date(v);
    if (d instanceof Date && !isNaN(d.getTime())) return d.toISOString();
    return new Date().toISOString();
  }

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

  function uniqueDays(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (typeof d === "string" && DAY_RE.test(d) && out.indexOf(d) < 0) out.push(d);
    }
    out.sort();
    return out;
  }

  function isDay(s) {
    return typeof s === "string" && (s === "" || DAY_RE.test(s));
  }

  function laterDay(a, b) {
    if (!a) return b || "";
    if (!b) return a || "";
    return a >= b ? a : b;
  }

  function laterIso(a, b) {
    if (!a) return b || "";
    if (!b) return a || "";
    return a >= b ? a : b;
  }

  function asCount(n) {
    const v = Math.floor(Number(n));
    return isFinite(v) && v > 0 ? v : 0;
  }

  function emptyWordRec() {
    return {
      box: 0,
      lastColdDay: "",
      lastReviewedDay: "",
      lastLookDay: "",
      lastDemoteDay: "",
      correct_days: [],
      reset_days: [],
      demoted_on: [],
      removed_days: [],
      got_it_count: 0,
      try_again_count: 0,
      hint_count: 0,
      last_seen_at: "",
      needsReview: false,
    };
  }

  function defaultSight() {
    return {
      deckVersion: SIGHT_DECK_VERSION,
      unlockedCount: Math.min(SIGHT_START, Math.max(1, activeSightWords().length)),
      words: {},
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

  function needsMigration(raw) {
    if (!raw || typeof raw !== "object") return true;
    return raw.deckVersion !== SIGHT_DECK_VERSION;
  }

  /* Replay Leitner events in date order. Later events win:
     a reset clears the box; a correct day advances at most once; a demotion
     on a box-3 word drops it to 2 and blocks re-mastery on that same day. */
  function replayBox(rec, storedBox) {
    const days = uniqueDays(rec.correct_days);
    const resets = uniqueDays(rec.reset_days);
    const demotes = uniqueDays(rec.demoted_on);
    const events = uniqueDays(days.concat(resets).concat(demotes));
    const startBox = typeof storedBox === "number" && isFinite(storedBox)
      ? Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(storedBox)))
      : 0;
    let box = days.length ? 0 : startBox;
    let lastCold = "";
    let needsReview = false;
    for (let i = 0; i < events.length; i++) {
      const day = events[i];
      if (resets.indexOf(day) >= 0) {
        box = 0;
        lastCold = "";
        needsReview = false;
      }
      if (demotes.indexOf(day) >= 0 && box >= SIGHT_MASTER_BOX) {
        box = 2;
        needsReview = true;
        lastCold = day;
      }
      if (days.indexOf(day) >= 0) {
        if (needsReview && demotes.indexOf(day) >= 0) {
          /* Demotion day cannot also be the re-mastering day. */
        } else if (lastCold !== day) {
          box = Math.min(SIGHT_MASTER_BOX, box + 1);
          lastCold = day;
          if (box >= SIGHT_MASTER_BOX) needsReview = false;
        }
      }
    }
    if (!days.length && demotes.length && startBox >= SIGHT_MASTER_BOX) {
      box = 2;
      needsReview = true;
    }
    return { box: box, lastColdDay: lastCold, needsReview: needsReview };
  }

  function normalizeWordRec(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const rec = emptyWordRec();
    rec.correct_days = uniqueDays(src.correct_days);
    rec.reset_days = uniqueDays(src.reset_days);
    rec.demoted_on = uniqueDays(src.demoted_on);
    rec.removed_days = uniqueDays(src.removed_days);
    rec.got_it_count = asCount(src.got_it_count);
    rec.try_again_count = asCount(src.try_again_count);
    rec.hint_count = asCount(src.hint_count);
    rec.last_seen_at = typeof src.last_seen_at === "string" ? src.last_seen_at : "";
    rec.lastReviewedDay = isDay(src.lastReviewedDay) ? src.lastReviewedDay : "";
    rec.lastLookDay = isDay(src.lastLookDay) ? src.lastLookDay : "";
    rec.lastDemoteDay = isDay(src.lastDemoteDay) ? src.lastDemoteDay : (rec.demoted_on.length ? rec.demoted_on[rec.demoted_on.length - 1] : "");
    const storedBox = typeof src.box === "number" && isFinite(src.box)
      ? Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(src.box)))
      : 0;
    const replayed = replayBox(rec, storedBox);
    const hasEvents = rec.correct_days.length || rec.reset_days.length || rec.demoted_on.length;
    if (hasEvents) {
      rec.box = replayed.box;
      rec.lastColdDay = replayed.lastColdDay || (isDay(src.lastColdDay) ? src.lastColdDay : "");
      rec.needsReview = replayed.needsReview;
    } else {
      rec.box = storedBox;
      rec.lastColdDay = isDay(src.lastColdDay) ? src.lastColdDay : "";
      rec.needsReview = src.needsReview === true || (storedBox === 2 && rec.demoted_on.length > 0);
    }
    if (rec.box >= SIGHT_MASTER_BOX) rec.needsReview = false;
    return rec;
  }

  function wordRec(sight, word) {
    const rec = sight && sight.words && sight.words[word];
    return rec ? normalizeWordRec(rec) : emptyWordRec();
  }

  function setWordRec(sight, word, rec) {
    sight.words[word] = normalizeWordRec(rec);
    sight.streak[word] = sight.words[word].box;
  }

  function refreshMastered(sight) {
    const mastered = [];
    const keys = Object.keys(sight.words || {});
    for (let i = 0; i < keys.length; i++) {
      const w = keys[i];
      if (wordRec(sight, w).box >= SIGHT_MASTER_BOX && mastered.indexOf(w) < 0) mastered.push(w);
    }
    if (Array.isArray(sight.mastered)) {
      for (let i = 0; i < sight.mastered.length; i++) {
        const w = sight.mastered[i];
        if (savedWord(w) && wordRec(sight, w).box >= SIGHT_MASTER_BOX && mastered.indexOf(w) < 0) mastered.push(w);
      }
    }
    sight.mastered = mastered;
    return sight;
  }

  function migrateFromV2(raw) {
    const base = defaultSight();
    if (!raw || typeof raw !== "object") return base;
    try {
      if (typeof raw.unlockedCount === "number" || typeof raw.unlockedCount === "string") {
        base.unlockedCount = clampUnlocked(raw.unlockedCount);
      }
      if (typeof raw.gotTotal === "number" && isFinite(raw.gotTotal) && raw.gotTotal >= 0) {
        base.gotTotal = Math.floor(raw.gotTotal);
      }
      if (Array.isArray(raw.missed)) {
        for (let i = 0; i < raw.missed.length; i++) {
          const w = raw.missed[i];
          if (savedWord(w) && base.missed.indexOf(w) < 0) base.missed.push(w);
        }
      }
      if (Array.isArray(raw.due)) {
        const unlocked = activeSightWords().slice(0, base.unlockedCount);
        for (let i = 0; i < raw.due.length; i++) {
          const d = raw.due[i];
          if (!d || typeof d !== "object") continue;
          if (!knownWord(d.word) || unlocked.indexOf(d.word) < 0) continue;
          const wait = typeof d.wait === "number" && isFinite(d.wait) ? Math.max(0, Math.min(3, Math.floor(d.wait))) : 1;
          base.due.push({ word: d.word, wait: wait });
        }
      }
      if (knownWord(raw.lastWord)) base.lastWord = raw.lastWord;
      const mastered = Array.isArray(raw.mastered) ? raw.mastered : [];
      for (let i = 0; i < mastered.length; i++) {
        const w = mastered[i];
        if (!savedWord(w)) continue;
        const rec = emptyWordRec();
        rec.box = SIGHT_MASTER_BOX;
        setWordRec(base, w, rec);
      }
      if (raw.streak && typeof raw.streak === "object") {
        const keys = Object.keys(raw.streak);
        for (let i = 0; i < keys.length; i++) {
          const w = keys[i];
          const n = raw.streak[w];
          if (!savedWord(w) || typeof n !== "number" || !isFinite(n) || n <= 0) continue;
          if (base.words[w] && base.words[w].box >= SIGHT_MASTER_BOX) continue;
          const rec = emptyWordRec();
          rec.box = Math.min(2, Math.floor(n));
          rec.lastColdDay = "";
          setWordRec(base, w, rec);
        }
      }
      return refreshMastered(base);
    } catch (e) {
      return base;
    }
  }

  function normalizeV3(raw) {
    const base = defaultSight();
    if (!raw || typeof raw !== "object") return base;
    try {
      base.unlockedCount = clampUnlocked(raw.unlockedCount);
      const unlocked = activeSightWords().slice(0, base.unlockedCount);
      const srcWords = raw.words && typeof raw.words === "object" ? raw.words : {};
      const keys = Object.keys(srcWords);
      for (let i = 0; i < keys.length; i++) {
        const w = keys[i];
        if (!savedWord(w)) continue;
        setWordRec(base, w, srcWords[w]);
      }
      if (Array.isArray(raw.mastered)) {
        for (let i = 0; i < raw.mastered.length; i++) {
          const w = raw.mastered[i];
          if (!savedWord(w)) continue;
          const rec = wordRec(base, w);
          if (rec.box < SIGHT_MASTER_BOX && rec.demoted_on.length === 0 && rec.reset_days.length === 0) {
            rec.box = SIGHT_MASTER_BOX;
            setWordRec(base, w, rec);
          }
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
      return refreshMastered(base);
    } catch (e) {
      return migrateFromV2(raw);
    }
  }

  function normalizeSight(raw) {
    try {
      if (!raw || typeof raw !== "object") return defaultSight();
      if (needsMigration(raw)) return migrateFromV2(raw);
      return normalizeV3(raw);
    } catch (e) {
      try {
        return migrateFromV2(raw);
      } catch (e2) {
        return defaultSight();
      }
    }
  }

  function migrateGameSave(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const out = {};
    try {
      const keys = Object.keys(src);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] === "sight") continue;
        out[keys[i]] = src[keys[i]];
      }
      if (typeof src.stars === "number" && isFinite(src.stars) && src.stars >= 0) out.stars = Math.floor(src.stars);
      out.sight = normalizeSight(src.sight);
      return out;
    } catch (e) {
      out.sight = defaultSight();
      if (typeof src.stars === "number" && isFinite(src.stars) && src.stars >= 0) out.stars = Math.floor(src.stars);
      return out;
    }
  }

  function unlockedWords(sight) {
    return activeSightWords().slice(0, clampUnlocked(sight.unlockedCount));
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
    if (mastered.length && learning.length && roll < SIGHT_REVIEW_RATE) {
      return pickFrom(withoutLast(mastered, last), rnd);
    }
    const missedActive = learning.filter(function (w) { return s.missed.indexOf(w) >= 0 && w !== last; });
    if (missedActive.length) return pickFrom(missedActive, rnd);
    if (coldDue.length) return pickFrom(withoutLast(coldDue, last), rnd);
    if (learning.length) return pickFrom(withoutLast(learning, last), rnd);
    return pickFrom(withoutLast(unlocked, last), rnd);
  }

  function dayProgressLabel(box, needsReview) {
    const n = Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(Number(box) || 0)));
    const shapes = [0, 1, 2].map(function (i) { return i < n ? "■" : "□"; }).join(" ");
    if (n >= SIGHT_MASTER_BOX) return shapes + "  3/3 days · Mastered";
    if (needsReview) return shapes + "  Needs review · " + n + "/3 days";
    return shapes + "  " + n + "/3 days";
  }

  function cueFor(word) {
    return { emoji: "🔤", label: String(word || "") + " — read the letters" };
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
    rec.last_seen_at = nowIso();
    rec.got_it_count += 1;
    next.gotTotal += 1;
    next.missed = next.missed.filter(function (w) { return w !== word; });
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
    } else if (rec.needsReview && rec.lastDemoteDay === today) {
      rec.lastLookDay = today;
      note += " Come back tomorrow to earn Mastered again";
      speak += " Come back tomorrow to earn Mastered again.";
    } else if (rec.lastColdDay !== today) {
      const prev = rec.box;
      rec.box = Math.min(SIGHT_MASTER_BOX, rec.box + 1);
      rec.lastColdDay = today;
      rec.lastLookDay = today;
      if (rec.correct_days.indexOf(today) < 0) rec.correct_days.push(today);
      rec.correct_days = uniqueDays(rec.correct_days);
      advanced = rec.box > prev;
      const wasReview = rec.needsReview;
      if (rec.box >= SIGHT_MASTER_BOX) rec.needsReview = false;
      if (prev < SIGHT_MASTER_BOX && rec.box >= SIGHT_MASTER_BOX) {
        masteredNow = true;
        stars += 1;
        note += " ★ Mastered " + word + "! ⭐ Bonus star!";
        speak += " Mastered! Bonus star!";
        if (!wasReview && next.unlockedCount < activeSightWords().length) {
          next.unlockedCount += 1;
          newWord = activeSightWords()[next.unlockedCount - 1];
          note += " New word unlocked: " + newWord + "!";
          speak += " New word unlocked: " + newWord + "!";
        }
      } else if (rec.box < SIGHT_MASTER_BOX) {
        note += " " + dayProgressLabel(rec.box, rec.needsReview);
      }
    } else {
      rec.lastLookDay = today;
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

  function applyTryAgain(sight, word, rnd, hintUsed) {
    const next = normalizeSight(sight);
    if (!knownWord(word) || unlockedWords(next).indexOf(word) < 0) {
      return { sight: next, speak: word || "", demoted: false };
    }
    const today = localToday();
    const rec = wordRec(next, word);
    rec.try_again_count += 1;
    rec.lastReviewedDay = today;
    rec.last_seen_at = nowIso();
    if (next.missed.indexOf(word) < 0) next.missed.push(word);
    const wait = (typeof rnd === "function" ? rnd() : Math.random()) < 0.5 ? 1 : 2;
    next.due = next.due.filter(function (d) { return d.word !== word; });
    next.due.push({ word: word, wait: wait });
    let demoted = false;
    const hinted = hintUsed === true;
    const firstLook = rec.lastLookDay !== today;
    if (!hinted && firstLook && rec.box >= SIGHT_MASTER_BOX && rec.lastDemoteDay !== today) {
      rec.box = 2;
      rec.needsReview = true;
      rec.lastDemoteDay = today;
      rec.lastLookDay = today;
      rec.lastColdDay = today;
      if (rec.demoted_on.indexOf(today) < 0) rec.demoted_on.push(today);
      rec.demoted_on = uniqueDays(rec.demoted_on);
      demoted = true;
    } else if (rec.needsReview && rec.box === 2 && rec.lastDemoteDay === today) {
      /* Practice misses on the demotion day keep the Needs review box. */
      if (!hinted && firstLook) rec.lastLookDay = today;
    } else if (rec.box < SIGHT_MASTER_BOX) {
      rec.box = 0;
      rec.lastColdDay = "";
      rec.needsReview = false;
      if (rec.reset_days.indexOf(today) < 0) rec.reset_days.push(today);
      rec.reset_days = uniqueDays(rec.reset_days);
      if (!hinted && firstLook) rec.lastLookDay = today;
    } else if (!hinted && firstLook) {
      rec.lastLookDay = today;
    }
    setWordRec(next, word, rec);
    refreshMastered(next);
    return { sight: next, speak: word, demoted: demoted };
  }

  function markShown(sight, word) {
    const next = normalizeSight(sight);
    next.due = tickDue(next.due).filter(function (d) { return d.word !== word; });
    next.lastWord = word;
    if (knownWord(word) && unlockedWords(next).indexOf(word) >= 0) {
      const rec = wordRec(next, word);
      rec.lastReviewedDay = localToday();
      rec.last_seen_at = nowIso();
      setWordRec(next, word, rec);
    }
    return refreshMastered(next);
  }

  function markHint(sight, word) {
    const next = normalizeSight(sight);
    if (!knownWord(word)) return next;
    const rec = wordRec(next, word);
    rec.hint_count += 1;
    rec.last_seen_at = nowIso();
    setWordRec(next, word, rec);
    return next;
  }

  function sightSummary(sight) {
    const s = normalizeSight(sight);
    return {
      unlocked: s.unlockedCount,
      mastered: s.mastered.length,
      total: activeSightWords().length,
      deckVersion: s.deckVersion,
    };
  }

  /* Merge two word records without letting a stale box-3 copy undo a later
     demotion. Days, resets, and demotions are unioned, then the box is
     replayed. If a demotion date is later than every correct day, the word
     stays at box 2 even if the other device still reports box 3. A correct
     day dated after the demotion can raise the box again. Counters take MAX.
     Unlocked count is merged separately and never decreases. */
  function mergeWordRec(localRec, remoteRec) {
    const L = normalizeWordRec(localRec);
    const R = normalizeWordRec(remoteRec);
    const out = emptyWordRec();
    out.correct_days = uniqueDays(L.correct_days.concat(R.correct_days));
    out.reset_days = uniqueDays(L.reset_days.concat(R.reset_days));
    out.demoted_on = uniqueDays(L.demoted_on.concat(R.demoted_on));
    out.removed_days = uniqueDays(L.removed_days.concat(R.removed_days));
    out.got_it_count = Math.max(L.got_it_count, R.got_it_count);
    out.try_again_count = Math.max(L.try_again_count, R.try_again_count);
    out.hint_count = Math.max(L.hint_count, R.hint_count);
    out.last_seen_at = laterIso(L.last_seen_at, R.last_seen_at);
    out.lastReviewedDay = laterDay(L.lastReviewedDay, R.lastReviewedDay);
    out.lastLookDay = laterDay(L.lastLookDay, R.lastLookDay);
    out.lastDemoteDay = laterDay(L.lastDemoteDay, R.lastDemoteDay);
    const replayed = replayBox(out, Math.max(L.box, R.box));
    const lastCorrect = out.correct_days.length ? out.correct_days[out.correct_days.length - 1] : "";
    const lastDemote = out.demoted_on.length ? out.demoted_on[out.demoted_on.length - 1] : "";
    const lastReset = out.reset_days.length ? out.reset_days[out.reset_days.length - 1] : "";
    if (out.correct_days.length || out.reset_days.length || out.demoted_on.length) {
      out.box = replayed.box;
      out.lastColdDay = replayed.lastColdDay;
      out.needsReview = replayed.needsReview;
    } else {
      out.box = Math.max(L.box, R.box);
      out.lastColdDay = laterDay(L.lastColdDay, R.lastColdDay);
      out.needsReview = L.needsReview || R.needsReview;
    }
    if (lastDemote && (!lastCorrect || lastDemote >= lastCorrect) && (!lastReset || lastDemote >= lastReset)) {
      if (out.box >= SIGHT_MASTER_BOX) out.box = 2;
      if (out.box === 2) out.needsReview = true;
    }
    if (out.box >= SIGHT_MASTER_BOX) out.needsReview = false;
    return normalizeWordRec(out);
  }

  function mergeSightProgress(localSight, remotePayload) {
    const local = normalizeSight(localSight);
    const remote = remotePayload && typeof remotePayload === "object" ? remotePayload : {};
    const remoteWords = remote.progress && typeof remote.progress === "object" ? remote.progress : (remote.words || remote.items || {});
    const out = normalizeSight(local);
    const keys = {};
    Object.keys(local.words || {}).forEach(function (k) { keys[k] = true; });
    if (Array.isArray(remoteWords)) {
      for (let i = 0; i < remoteWords.length; i++) {
        const item = remoteWords[i];
        if (item && item.word) keys[item.word] = true;
      }
    } else if (remoteWords && typeof remoteWords === "object") {
      Object.keys(remoteWords).forEach(function (k) { keys[k] = true; });
    }
    Object.keys(keys).forEach(function (word) {
      let remoteRec = null;
      if (Array.isArray(remoteWords)) {
        for (let i = 0; i < remoteWords.length; i++) {
          if (remoteWords[i] && remoteWords[i].word === word) remoteRec = remoteWords[i];
        }
      } else if (remoteWords && remoteWords[word]) {
        remoteRec = remoteWords[word];
      }
      out.words[word] = mergeWordRec(local.words[word], remoteRec);
    });
    const remoteState = remote.state && typeof remote.state === "object" ? remote.state : remote;
    const remoteUnlocked = remoteState && typeof remoteState.unlocked_count === "number"
      ? remoteState.unlocked_count
      : (remoteState && typeof remoteState.unlockedCount === "number" ? remoteState.unlockedCount : 0);
    out.unlockedCount = clampUnlocked(Math.max(local.unlockedCount, remoteUnlocked || 0));
    if (Array.isArray(local.missed)) out.missed = local.missed.slice();
    refreshMastered(out);
    return out;
  }

  function progressItemsArray(sight) {
    const s = normalizeSight(sight);
    return Object.keys(s.words).map(function (word) {
      const rec = wordRec(s, word);
      return {
        word: word,
        box: rec.box,
        correct_days: rec.correct_days.slice(),
        reset_days: rec.reset_days.slice(),
        demoted_on: rec.demoted_on.slice(),
        removed_days: rec.removed_days.slice(),
        got_it_count: rec.got_it_count,
        try_again_count: rec.try_again_count,
        hint_count: rec.hint_count,
        last_seen_at: rec.last_seen_at,
      };
    });
  }

  function createDirtySync() {
    const versions = {};
    const dirty = {};

    function mark(word) {
      const key = String(word || "");
      if (!key) return;
      versions[key] = (versions[key] || 0) + 1;
      dirty[key] = versions[key];
    }

    function markAll(sight) {
      const s = normalizeSight(sight);
      Object.keys(s.words).forEach(mark);
    }

    function snapshot(sight, full) {
      const s = normalizeSight(sight);
      const keys = full ? Object.keys(s.words) : Object.keys(dirty);
      const sentVersions = {};
      const items = [];
      const sentKeys = [];
      for (let i = 0; i < keys.length; i++) {
        const word = keys[i];
        if (!s.words[word]) continue;
        sentKeys.push(word);
        sentVersions[word] = versions[word] || 0;
        const rec = wordRec(s, word);
        items.push({
          word: word,
          box: rec.box,
          correct_days: rec.correct_days.slice(),
          reset_days: rec.reset_days.slice(),
          demoted_on: rec.demoted_on.slice(),
          removed_days: rec.removed_days.slice(),
          got_it_count: rec.got_it_count,
          try_again_count: rec.try_again_count,
          hint_count: rec.hint_count,
          last_seen_at: rec.last_seen_at,
        });
      }
      return { keys: sentKeys, items: items, versions: sentVersions, full: !!full };
    }

    function ack(snap) {
      if (!snap || !snap.keys) return;
      for (let i = 0; i < snap.keys.length; i++) {
        const word = snap.keys[i];
        const current = versions[word] || 0;
        const sent = snap.versions && snap.versions[word] != null ? snap.versions[word] : 0;
        if (current === sent) delete dirty[word];
      }
    }

    function dirtyKeys() {
      return Object.keys(dirty);
    }

    function isDirty(word) {
      return Object.prototype.hasOwnProperty.call(dirty, String(word || ""));
    }

    return {
      mark: mark,
      markAll: markAll,
      snapshot: snapshot,
      ack: ack,
      dirtyKeys: dirtyKeys,
      isDirty: isDirty,
    };
  }

  function chunkSnapshot(snap, size) {
    const limit = Math.max(1, Number(size) || SIGHT_SYNC_CHUNK);
    const items = snap && Array.isArray(snap.items) ? snap.items : [];
    const keys = snap && Array.isArray(snap.keys) ? snap.keys : [];
    const chunks = [];
    for (let i = 0; i < items.length; i += limit) {
      const chunkKeys = keys.slice(i, i + limit);
      const versions = {};
      for (let k = 0; k < chunkKeys.length; k++) {
        const key = chunkKeys[k];
        versions[key] = snap.versions && snap.versions[key] != null ? snap.versions[key] : 0;
      }
      chunks.push({
        keys: chunkKeys,
        items: items.slice(i, i + limit),
        versions: versions,
        full: !!(snap && snap.full),
      });
    }
    return chunks;
  }

  async function pushDirtyChunks(dirty, snap, sendChunk) {
    const chunks = chunkSnapshot(snap, SIGHT_SYNC_CHUNK);
    if (!chunks.length) return { ok: true, chunks: 0, acked: 0 };
    let acked = 0;
    for (let i = 0; i < chunks.length; i++) {
      let result;
      try {
        result = await sendChunk(chunks[i], i, chunks.length);
      } catch (err) {
        return { ok: false, chunks: chunks.length, acked: acked, error: err };
      }
      if (!result || result.ok !== true) {
        return {
          ok: false,
          chunks: chunks.length,
          acked: acked,
          status: result && result.status,
        };
      }
      if (dirty && typeof dirty.ack === "function") dirty.ack(chunks[i]);
      acked += 1;
    }
    return { ok: true, chunks: chunks.length, acked: acked };
  }

  function readAuth(storage) {
    try {
      if (!storage || typeof storage.getItem !== "function") return null;
      const raw = storage.getItem(SIGHT_AUTH_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || typeof parsed.token !== "string" || !parsed.token) return null;
      if (parsed.passphrase) return { token: parsed.token, expiresAt: parsed.expiresAt || "", role: parsed.role || "" };
      if (parsed.expiresAt && Date.parse(parsed.expiresAt) && Date.parse(parsed.expiresAt) < Date.now()) return null;
      return { token: parsed.token, expiresAt: parsed.expiresAt || "", role: parsed.role || "" };
    } catch (e) {
      return null;
    }
  }

  function writeAuth(storage, auth) {
    try {
      if (!storage || typeof storage.setItem !== "function") return false;
      if (!auth || !auth.token) {
        if (typeof storage.removeItem === "function") storage.removeItem(SIGHT_AUTH_KEY);
        return true;
      }
      storage.setItem(SIGHT_AUTH_KEY, JSON.stringify({
        token: String(auth.token),
        expiresAt: auth.expiresAt || "",
        role: auth.role || "",
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function promptDismissed(storage) {
    try {
      return Boolean(storage && storage.getItem && storage.getItem(SIGHT_PROMPT_KEY) === "dismissed");
    } catch (e) {
      return false;
    }
  }

  function dismissPrompt(storage) {
    try {
      if (storage && storage.setItem) storage.setItem(SIGHT_PROMPT_KEY, "dismissed");
      return true;
    } catch (e) {
      return false;
    }
  }

  function shouldShowSignInPrompt(storage, signedIn) {
    if (signedIn) return false;
    return !promptDismissed(storage);
  }

  function syncBadgeState(signedIn, online) {
    if (!signedIn) return { state: "signin", label: "Sign in to sync", border: "dotted" };
    if (!online) return { state: "offline", label: "Offline / Saved on this device", border: "dashed" };
    return { state: "synced", label: "Synced", border: "solid" };
  }

  function handleAuthFailure(storage, dirtySync) {
    writeAuth(storage, null);
    return {
      signedIn: false,
      sync: syncBadgeState(false, false),
      dirtyKeys: dirtySync && dirtySync.dirtyKeys ? dirtySync.dirtyKeys() : [],
    };
  }

  return {
    SIGHT_WORDS: SIGHT_WORDS,
    SIGHT_START: SIGHT_START,
    SIGHT_MASTER_STREAK: SIGHT_MASTER_STREAK,
    SIGHT_MASTER_BOX: SIGHT_MASTER_BOX,
    SIGHT_DECK_VERSION: SIGHT_DECK_VERSION,
    SIGHT_STAR_EVERY_GOT: SIGHT_STAR_EVERY_GOT,
    SIGHT_REVIEW_RATE: SIGHT_REVIEW_RATE,
    SIGHT_CACHE_KEY: SIGHT_CACHE_KEY,
    SIGHT_WORDS_URL: SIGHT_WORDS_URL,
    SIGHT_FETCH_MS: SIGHT_FETCH_MS,
    SIGHT_AUTH_KEY: SIGHT_AUTH_KEY,
    SIGHT_PROMPT_KEY: SIGHT_PROMPT_KEY,
    SIGHT_API_BASE: SIGHT_API_BASE,
    SIGHT_SYNC_PUSH_MS: SIGHT_SYNC_PUSH_MS,
    SIGHT_SYNC_CHUNK: SIGHT_SYNC_CHUNK,
    SIGHT_TOKEN_MAX_AGE: SIGHT_TOKEN_MAX_AGE,
    setClock: setClock,
    resetClock: resetClock,
    localToday: localToday,
    nowIso: nowIso,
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
    markHint: markHint,
    sightSummary: sightSummary,
    dayProgressLabel: dayProgressLabel,
    cueFor: cueFor,
    freshHintState: freshHintState,
    markHintUsed: markHintUsed,
    isMastered: isMastered,
    mergeDynamicSightWords: mergeDynamicSightWords,
    activeSightWords: activeSightWords,
    setActiveSightWords: setActiveSightWords,
    resetActiveSightWords: resetActiveSightWords,
    readSightWordsCache: readSightWordsCache,
    writeSightWordsCache: writeSightWordsCache,
    applyCachedOrBaseSightWords: applyCachedOrBaseSightWords,
    resolveSightWordsDeck: resolveSightWordsDeck,
    fetchSightWordsPayload: fetchSightWordsPayload,
    mergeWordRec: mergeWordRec,
    mergeSightProgress: mergeSightProgress,
    progressItemsArray: progressItemsArray,
    createDirtySync: createDirtySync,
    chunkSnapshot: chunkSnapshot,
    pushDirtyChunks: pushDirtyChunks,
    readAuth: readAuth,
    writeAuth: writeAuth,
    promptDismissed: promptDismissed,
    dismissPrompt: dismissPrompt,
    shouldShowSignInPrompt: shouldShowSignInPrompt,
    syncBadgeState: syncBadgeState,
    handleAuthFailure: handleAuthFailure,
    replayBox: replayBox,
  };
});
