// Adaptive practice: per-item boxes, due weighting, and strand level changes.
// Pure functions — safe to unit-test in Node.

export const NUM_POOLS = {
  1: [1, 2, 3, 4, 5],
  2: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  3: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
};

// Tricky look-alikes used as decoys only at numbers level 3.
export const TRICKY_DECOYS = {
  6: [9],
  9: [6],
  12: [21],
  13: [31],
  15: [51],
  17: [71],
  19: [91]
};

export const CONFUSING_LOWER = {
  b: ["d", "p", "q"],
  d: ["b", "p", "q"],
  p: ["b", "d", "q"],
  q: ["b", "d", "p"]
};

export const LETTERS_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
export const LETTERS_LOWER = "abcdefghijklmnopqrstuvwxyz".split("");

export function allAddFacts(maxSum) {
  const out = [];
  for (let a = 1; a <= maxSum - 1; a++) {
    for (let b = 1; a + b <= maxSum; b++) {
      out.push({ id: a + "+" + b, a: a, b: b, sum: a + b });
    }
  }
  return out;
}

export const ADD_FACTS_5 = allAddFacts(5);
export const ADD_FACTS_10 = allAddFacts(10);

export function addPool(level) {
  return level >= 2 ? ADD_FACTS_10 : ADD_FACTS_5;
}

export function showAddDots(level) {
  return level < 3;
}

export function numbersPool(level) {
  const lv = clampLevel(level, 3);
  return NUM_POOLS[lv].slice();
}

export function lettersPool(level) {
  const lv = clampLevel(level, 3);
  if (lv === 1) return LETTERS_UPPER.slice();
  return LETTERS_LOWER.slice();
}

export function clampLevel(n, max) {
  n = Math.floor(Number(n) || 1);
  if (n < 1) return 1;
  if (n > max) return max;
  return n;
}

export function emptyItem() {
  return { box: 0, seen: 0, correct: 0 };
}

export function defaultStrand(level) {
  return {
    level: clampLevel(level || 1, 3),
    enabled: true,
    recent: [],
    items: {}
  };
}

export function getItem(strand, id) {
  const it = strand.items[id];
  if (it) return it;
  return emptyItem();
}

export function recordAnswer(strand, id, correct) {
  const next = {
    level: strand.level,
    enabled: strand.enabled,
    recent: strand.recent.slice(),
    items: Object.assign({}, strand.items)
  };
  const cur = getItem(strand, id);
  const item = { box: cur.box, seen: cur.seen + 1, correct: cur.correct + (correct ? 1 : 0) };
  if (correct) item.box = Math.min(5, cur.box === 0 ? 1 : cur.box + 1);
  else item.box = 1;
  next.items[id] = item;
  next.recent = next.recent.concat([correct ? 1 : 0]);
  if (next.recent.length > 10) next.recent = next.recent.slice(-10);
  return maybeAdjustLevel(next);
}

// Level up if ~80% of the last 10 at this level are correct.
// Step down gently if under 40%. After a change, start a fresh window
// so the strand does not bounce immediately.
export function maybeAdjustLevel(strand, maxLevel) {
  maxLevel = maxLevel || 3;
  const recent = strand.recent || [];
  if (recent.length < 10) return strand;
  let ok = 0;
  for (let i = 0; i < recent.length; i++) if (recent[i]) ok++;
  const rate = ok / recent.length;
  let level = strand.level;
  if (rate >= 0.8 && level < maxLevel) level += 1;
  else if (rate < 0.4 && level > 1) level -= 1;
  else return strand;
  return {
    level: level,
    enabled: strand.enabled,
    recent: [],
    items: strand.items
  };
}

export function accuracy(recent) {
  if (!recent || !recent.length) return null;
  let ok = 0;
  for (let i = 0; i < recent.length; i++) if (recent[i]) ok++;
  return ok / recent.length;
}

// Lower box / unseen / missed items come back sooner (higher weight).
export function itemWeight(item, nowTick, lastSeenTick) {
  const box = item && typeof item.box === "number" ? item.box : 0;
  if (box === 0) return 8;
  if (box === 1) return 10;
  if (box === 2) return 4;
  if (box === 3) return 2;
  if (box === 4) return 1;
  return 0.5;
}

export function pickItem(strand, pool, rng) {
  rng = rng || Math.random;
  let total = 0;
  const weights = [];
  for (let i = 0; i < pool.length; i++) {
    const w = itemWeight(getItem(strand, String(pool[i])));
    weights.push(w);
    total += w;
  }
  if (total <= 0) return String(pool[Math.floor(rng() * pool.length)]);
  let r = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return String(pool[i]);
  }
  return String(pool[pool.length - 1]);
}

export function pickDecoys(kind, level, correct, pool, rng, count) {
  rng = rng || Math.random;
  count = count == null ? 4 : count;
  const out = [];
  const used = {};
  used[String(correct)] = true;

  function add(v) {
    const s = String(v);
    if (used[s]) return false;
    used[s] = true;
    out.push(s);
    return out.length >= count;
  }

  if (kind === "numbers" && level >= 3) {
    const trick = TRICKY_DECOYS[correct] || TRICKY_DECOYS[Number(correct)];
    if (trick) {
      for (let i = 0; i < trick.length; i++) if (add(trick[i])) return out;
    }
  }
  if (kind === "letters" && level >= 3) {
    const trick = CONFUSING_LOWER[String(correct)];
    if (trick) {
      const shuffled = shuffle(trick.slice(), rng);
      for (let i = 0; i < shuffled.length; i++) if (add(shuffled[i])) return out;
    }
  }

  const extra = pool.slice();
  if (kind === "numbers" && level >= 3) {
    extra.push(21, 31, 51, 91);
  }
  const bag = shuffle(extra, rng);
  for (let i = 0; i < bag.length; i++) {
    if (String(bag[i]) === String(correct)) continue;
    if (add(bag[i])) return out;
  }
  // Last resort unique fillers (keep going until we have `count` distinct options)
  let n = 1;
  const letterAlpha = /[A-Z]/.test(String(correct)) ? LETTERS_UPPER : LETTERS_LOWER;
  while (out.length < count && n < 120) {
    if (kind === "letters") add(letterAlpha[(n - 1) % letterAlpha.length]);
    else add(n);
    n++;
  }
  return out;
}

export function shuffle(arr, rng) {
  rng = rng || Math.random;
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

export function isAddingUnlocked(save) {
  if (save.strands.adding.unlocked) return true;
  if (save.strands.numbers.level < 2) return false;
  let solid = 0;
  for (let n = 1; n <= 10; n++) {
    const it = getItem(save.strands.numbers, String(n));
    if (it.box >= 2) solid++;
  }
  return solid >= 8;
}

export function enabledStrands(save) {
  const out = [];
  if (save.strands.numbers.enabled) out.push("numbers");
  if (save.strands.letters.enabled) out.push("letters");
  if (save.strands.adding.enabled && isAddingUnlocked(save)) out.push("adding");
  if (!out.length) out.push("numbers");
  return out;
}

export function itemStatus(item) {
  const box = item && item.box ? item.box : 0;
  if (box >= 4) return "mastered";
  if (box >= 2) return "learning";
  if (box === 1) return "practice";
  return "unseen";
}
