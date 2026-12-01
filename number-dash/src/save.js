// Persist and portable save codes. Key name is not shown in the UI.

export const SAVE_KEY = "sneezy-number-dash-v1";
export const SAVE_VERSION = 1;
export const CODE_PREFIX = "DASH";
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const CAR_COLORS = [
  { id: "navy", name: "Sky Navy", paint: "#1E3A5F", cost: 0 },
  { id: "yellow", name: "Sunny Yellow", paint: "#EAB308", cost: 10 },
  { id: "red", name: "Race Red", paint: "#DC2626", cost: 25 },
  { id: "teal", name: "Ocean Teal", paint: "#0D9488", cost: 50 },
  { id: "gold", name: "Shiny Gold", paint: "#D4A017", cost: 100 }
];

export const CAR_HATS = [
  { id: "none", name: "No hat", cost: 0 },
  { id: "cap", name: "Race cap", cost: 10 },
  { id: "party", name: "Party hat", cost: 25 },
  { id: "bow", name: "Bow", cost: 50 },
  { id: "crown", name: "Crown", cost: 100 }
];

import { defaultStrand, clampLevel, isAddingUnlocked } from "./adaptive.js";

export function defaultSave() {
  return {
    v: SAVE_VERSION,
    stars: 0,
    color: "navy",
    hat: "none",
    strands: {
      numbers: defaultStrand(1),
      letters: defaultStrand(1),
      adding: Object.assign(defaultStrand(1), { enabled: true, unlocked: false })
    }
  };
}

export function unlockedIds(stars) {
  const out = [];
  CAR_COLORS.forEach((c) => { if (c.cost <= stars) out.push(c.id); });
  CAR_HATS.forEach((h) => { if (h.cost <= stars) out.push("hat:" + h.id); });
  return out;
}

export function nextReward(stars) {
  const all = CAR_COLORS.concat(CAR_HATS).filter((x) => x.cost > 0).sort((a, b) => a.cost - b.cost);
  for (let i = 0; i < all.length; i++) if (all[i].cost > stars) return all[i];
  return null;
}

function cloneStrand(s) {
  const items = {};
  if (s && s.items) {
    Object.keys(s.items).forEach((k) => {
      const it = s.items[k];
      items[k] = { box: it.box | 0, seen: it.seen | 0, correct: it.correct | 0 };
    });
  }
  const recent = Array.isArray(s && s.recent) ? s.recent.map((x) => (x ? 1 : 0)).slice(-10) : [];
  return {
    level: clampLevel(s && s.level, 3),
    enabled: !s || s.enabled !== false,
    unlocked: !!(s && s.unlocked),
    recent: recent,
    items: items
  };
}

export function normalizeSave(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== "object") return base;
  if (typeof raw.stars === "number" && isFinite(raw.stars) && raw.stars >= 0) {
    base.stars = Math.min(65535, Math.floor(raw.stars));
  }
  const colors = CAR_COLORS.map((c) => c.id);
  const hats = CAR_HATS.map((h) => h.id);
  if (typeof raw.color === "string" && colors.indexOf(raw.color) >= 0) base.color = raw.color;
  if (typeof raw.hat === "string" && hats.indexOf(raw.hat) >= 0) base.hat = raw.hat;
  const have = unlockedIds(base.stars);
  if (have.indexOf(base.color) < 0) base.color = "navy";
  if (have.indexOf("hat:" + base.hat) < 0) base.hat = "none";
  const src = raw.strands || {};
  base.strands.numbers = cloneStrand(src.numbers);
  base.strands.letters = cloneStrand(src.letters);
  base.strands.adding = cloneStrand(src.adding);
  if (src.adding && src.adding.unlocked) base.strands.adding.unlocked = true;
  if (isAddingUnlocked(base)) base.strands.adding.unlocked = true;
  return base;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return normalizeSave(JSON.parse(raw));
  } catch (e) {
    return defaultSave();
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch (e) { /* private mode */ }
}

function crc16(bytes) {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

function pushBits(bits, val, n) {
  for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
}

function readBits(bits, pos, n) {
  let v = 0;
  for (let i = 0; i < n; i++) v = (v << 1) | (bits[pos + i] || 0);
  return v;
}

const NUM_IDS = [];
for (let i = 1; i <= 20; i++) NUM_IDS.push(String(i));
const ADD_IDS = [];
for (let a = 1; a <= 9; a++) for (let b = 1; a + b <= 10; b++) ADD_IDS.push(a + "+" + b);

function collectIds() {
  const lettersU = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const lettersL = "abcdefghijklmnopqrstuvwxyz".split("");
  return NUM_IDS.concat(lettersU, lettersL, ADD_IDS);
}

const ALL_IDS = collectIds(); // 20+26+26+45 = 117

function boxOf(strand, id) {
  const it = strand.items[id];
  return it && it.box ? Math.min(7, it.box) : 0;
}

export function encodeSave(save) {
  const s = normalizeSave(save);
  const bits = [];
  pushBits(bits, SAVE_VERSION, 8);
  pushBits(bits, Math.min(65535, s.stars), 16);
  pushBits(bits, Math.max(0, CAR_COLORS.findIndex((c) => c.id === s.color)), 3);
  pushBits(bits, Math.max(0, CAR_HATS.findIndex((h) => h.id === s.hat)), 3);
  const packStrand = (st, extraUnlock) => {
    pushBits(bits, st.level, 2);
    pushBits(bits, st.enabled ? 1 : 0, 1);
    if (extraUnlock) pushBits(bits, st.unlocked ? 1 : 0, 1);
    const rec = st.recent.slice(-10);
    while (rec.length < 10) rec.unshift(0);
    for (let i = 0; i < 10; i++) pushBits(bits, rec[i] ? 1 : 0, 1);
  };
  packStrand(s.strands.numbers, false);
  packStrand(s.strands.letters, false);
  packStrand(s.strands.adding, true);

  // 3 bits per item box, in a fixed id order
  ALL_IDS.forEach((id) => {
    let st = s.strands.numbers;
    if (id.match(/^[A-Z]$/)) st = s.strands.letters;
    else if (id.match(/^[a-z]$/)) st = s.strands.letters;
    else if (id.indexOf("+") >= 0) st = s.strands.adding;
    pushBits(bits, boxOf(st, id), 3);
  });

  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | (bits[i + j] || 0);
    bytes.push(v);
  }
  const c = crc16(bytes);
  bytes.push(c >> 8, c & 255);

  let acc = 0, n = 0, out = "";
  for (let i = 0; i < bytes.length; i++) {
    acc = (acc << 8) | bytes[i];
    n += 8;
    while (n >= 5) {
      out += B32[(acc >> (n - 5)) & 31];
      n -= 5;
    }
  }
  if (n > 0) out += B32[(acc << (5 - n)) & 31];
  const groups = [];
  for (let i = 0; i < out.length; i += 4) groups.push(out.slice(i, i + 4));
  return CODE_PREFIX + "-" + groups.join("-");
}

export function decodeCode(text) {
  try {
    let t = String(text || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (t.indexOf(CODE_PREFIX) === 0) t = t.slice(CODE_PREFIX.length);
    t = t.replace(/O/g, "0").replace(/[IL]/g, "1");
    if (t.length < 20) return { save: null, error: "That code is too short. Check it and try again." };
    const bytes = [];
    let acc = 0, n = 0;
    for (let i = 0; i < t.length; i++) {
      const d = B32.indexOf(t[i]);
      if (d < 0) return { save: null, error: "That code doesn't look right. Check the letters and try again." };
      acc = (acc << 5) | d;
      n += 5;
      if (n >= 8) {
        bytes.push((acc >> (n - 8)) & 255);
        n -= 8;
      }
    }
    if (bytes.length < 12) return { save: null, error: "That code doesn't look right. Check the letters and try again." };
    const body = bytes.slice(0, bytes.length - 2);
    const c = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
    if (crc16(body) !== c) return { save: null, error: "That code doesn't look right. Check the letters and try again." };

    const bits = [];
    for (let i = 0; i < body.length; i++) {
      for (let j = 7; j >= 0; j--) bits.push((body[i] >> j) & 1);
    }
    let pos = 0;
    const read = (k) => {
      const v = readBits(bits, pos, k);
      pos += k;
      return v;
    };
    const ver = read(8);
    if (ver !== SAVE_VERSION) return { save: null, error: "That code is from a different version of the game." };
    const save = defaultSave();
    save.stars = read(16);
    const ci = read(3);
    const hi = read(3);
    save.color = (CAR_COLORS[ci] || CAR_COLORS[0]).id;
    save.hat = (CAR_HATS[hi] || CAR_HATS[0]).id;
    const unpack = (extraUnlock) => {
      const st = defaultStrand(1);
      st.level = clampLevel(read(2), 3);
      if (st.level < 1) st.level = 1;
      st.enabled = read(1) === 1;
      if (extraUnlock) st.unlocked = read(1) === 1;
      st.recent = [];
      for (let i = 0; i < 10; i++) st.recent.push(read(1));
      // trim leading zeros so a short history doesn't look like 10 misses
      while (st.recent.length && !st.recent[0]) st.recent.shift();
      return st;
    };
    save.strands.numbers = unpack(false);
    save.strands.letters = unpack(false);
    save.strands.adding = unpack(true);
    ALL_IDS.forEach((id) => {
      const box = read(3);
      if (!box) return;
      let st = save.strands.numbers;
      if (id.match(/^[A-Za-z]$/)) st = save.strands.letters;
      else if (id.indexOf("+") >= 0) st = save.strands.adding;
      st.items[id] = { box: box, seen: box, correct: Math.max(0, box - 1) };
    });
    return { save: normalizeSave(save), error: "" };
  } catch (e) {
    return { save: null, error: "That code doesn't look right. Check the letters and try again." };
  }
}

export function codeSummary(save) {
  const s = normalizeSave(save);
  return "Stars: " + s.stars +
    ". Numbers L" + s.strands.numbers.level +
    ", letters L" + s.strands.letters.level +
    (s.strands.adding.unlocked ? ", adding L" + s.strands.adding.level : ", adding locked") +
    ".";
}
