import { useState, useEffect, useGrokTheme } from "grok/canvas";
import type { CSSProperties, GrokTheme, ReactNode } from "grok/canvas";

/* ===================== WORD POND WORD LIST (easy to update) =====================
   Reading words used in Word Pond.
   To add words from a new book: APPEND them to the END of WORD_LIST (save codes refer to
   list positions, so don't reorder or delete), and add a LOOKALIKES entry for each.
   SHAKY_WORDS start out shown more often until they are answered right. */
const WORD_LIST: string[] = [
  "I", "see", "is", "the", "in", "can", "a", "and", "on", "has", "go", "goes",
  "sat", "sun", "hot", "mud", "dig", "wet", "nap", "hug", "dog", "big", "run", "hop",
  "bus", "bag", "mat", "pen", "top", "fun", "sit",
];
const SHAKY_WORDS: string[] = ["goes", "has", "top"];
/* Look-alike wrong answers (no sound-alike words such as sun/son or see/sea).
   Distractors may be words she hasn't learned yet. */
const LOOKALIKES: { [w: string]: string[] } = {
  I: ["a", "it", "if", "in"],
  see: ["seed", "set", "she", "bee"],
  is: ["it", "in", "his", "as"],
  the: ["then", "they", "them", "she"],
  in: ["on", "it", "is", "an"],
  can: ["cat", "cap", "man", "car"],
  a: ["an", "at", "I", "as"],
  and: ["an", "end", "sand", "hand"],
  on: ["no", "in", "an", "of"],
  has: ["hat", "his", "had", "ham"],
  go: ["no", "so", "got", "do"],
  goes: ["go", "gets", "does", "toes"],
  sat: ["sit", "set", "mat", "bat"],
  sun: ["run", "bun", "sit", "fun"],
  hot: ["hat", "hit", "pot", "hop"],
  mud: ["mad", "bud", "mug", "map"],
  dig: ["dog", "big", "pig", "did"],
  wet: ["web", "pet", "wit", "net"],
  nap: ["map", "nip", "cap", "tap"],
  hug: ["bug", "hum", "mug", "hut"],
  dog: ["dig", "log", "dot", "fog"],
  big: ["bag", "pig", "bug", "dig"],
  run: ["ran", "sun", "rug", "rub"],
  hop: ["hip", "top", "hot", "mop"],
  bus: ["bug", "but", "bun", "us"],
  bag: ["big", "bat", "rag", "beg"],
  mat: ["man", "cat", "met", "map"],
  pen: ["pin", "ten", "pan", "peg"],
  top: ["tap", "tip", "pot", "toy"],
  fun: ["fan", "fin", "sun", "bun"],
  sit: ["sat", "set", "pit", "sip"],
};
/* Sound-alike words that must never be a wrong answer for the key word. */
const HOMOPHONES: { [w: string]: string[] } = {
  sun: ["son"], see: ["sea", "c"], I: ["eye"], a: ["uh"], in: ["inn"], hop: [], bus: [], hug: [], hot: [],
};
const WORD_ROUND = 8;
const MERMAID_NAME = "Marina";

type Mode = "add" | "sub" | "missing" | "place" | "compare" | "skip" | "story" | "shape" | "measure";
type Path = Mode | "word" | "trivia";
type Slot = "hat" | "face" | "neck" | "hold";
type MSlot = "friend" | "hair" | "mhead" | "mneck" | "mtail" | "mhold" | "pet" | "scene";
type Screen = "home" | "dress" | "play" | "words" | "grownup" | "trivia" | "sight";
type Friend = "capy" | "mermaid";
type QKind = "number" | "choice";

type Part = {
  prompt: string;
  speak: string;
  answer: number | string;
  kind: QKind;
  choices: Array<number | string>;
  hint1: string;
  hint2: string;
  done: string;
  layout?: "row" | "stack" | "base";
};

type Visual = { label: string; tens: number; ones: number; showCounts: boolean };

type Q = {
  mode: Mode;
  prompt: string;
  parts: Part[];
  helpParts: Part[];
  visuals: Visual[];
  reveal: number;
  board: number;
  guided: boolean;
  art: Art | null;
  tag: string;
};

type Levels = { [K in Path]: number };

/* Word Pond spaced-repetition stats per word: b = box 0-5 (0 = shaky), c/m = right/missed (capped 15),
   d = the card number when it is due again (never below wtick). */
type WStat = { b: number; c: number; m: number; d: number };

type Save = {
  stars: number;
  hat: string;
  face: string;
  neck: string;
  hold: string;
  unlocked: string[];
  levels: Levels;
  mastered: Mode[];
  tried: Mode[];
  friend: Friend;
  hair: string;
  mhead: string;
  mneck: string;
  mtail: string;
  mhold: string;
  seahorse: boolean;
  dolphin: boolean;
  ocean: boolean;
  castle: boolean;
  words: { [w: string]: WStat };
  wtick: number;
  last: Path;
  /* Trivia was added after the other paths. Missing on older saves, so it defaults to not started. */
  triviaTried: boolean;
  triviaMastered: boolean;
  /* Sight Words was added after trivia. Missing on older saves, so it starts with the first 5 words. */
  sight: SightSave;
};

type SightDue = { word: string; wait: number };
type SightWordRec = {
  box: number;
  lastColdDay: string;
  lastReviewedDay: string;
  lastLookDay: string;
  lastDemoteDay: string;
  correct_days: string[];
  reset_days: string[];
  demoted_on: string[];
  removed_days: string[];
  got_it_count: number;
  try_again_count: number;
  hint_count: number;
  last_seen_at: string;
  needsReview: boolean;
};
type SightSave = {
  deckVersion: number;
  unlockedCount: number;
  words: { [word: string]: SightWordRec };
  streak: { [word: string]: number };
  mastered: string[];
  missed: string[];
  due: SightDue[];
  gotTotal: number;
  lastWord: string;
};
type SightHintState = { hintUsed: boolean; peekOpen: boolean };

type Item = { id: string; slot: Slot; name: string; cost: number };
type MItem = { id: string; slot: MSlot; name: string; cost: number; big?: boolean; color?: string };

const SAVE_KEY = "capy-math-adventure-v1";
const MODES: Mode[] = ["add", "sub", "missing", "place", "compare", "skip", "story", "shape", "measure"];
/* PATHS order is part of the save format: new paths are only ever appended.
   The first 8 pack 2 levels per byte. Shape, Measures, and Trivia each have their own byte. */
const PATHS: Path[] = ["add", "sub", "missing", "place", "compare", "skip", "story", "word", "shape", "measure", "trivia"];
const SLOTS: Slot[] = ["hat", "face", "neck", "hold"];

const ITEMS: Item[] = [
  { id: "flower", slot: "hat", name: "Flower", cost: 5 },
  { id: "party", slot: "hat", name: "Party hat", cost: 10 },
  { id: "princess", slot: "hat", name: "Princess crown", cost: 15 },
  { id: "cowboy", slot: "hat", name: "Cowboy hat", cost: 20 },
  { id: "wizard", slot: "hat", name: "Wizard hat", cost: 25 },
  { id: "chef", slot: "hat", name: "Chef hat", cost: 30 },
  { id: "rainbow", slot: "hat", name: "Rainbow bow", cost: 40 },
  { id: "crown", slot: "hat", name: "Golden crown", cost: 50 },
  { id: "sunglasses", slot: "face", name: "Sunglasses", cost: 60 },
  { id: "bowtie", slot: "neck", name: "Bow tie", cost: 70 },
  { id: "balloon", slot: "hold", name: "Balloon", cost: 80 },
  { id: "hearts", slot: "face", name: "Heart glasses", cost: 90 },
  { id: "scarf", slot: "neck", name: "Cozy scarf", cost: 100 },
  { id: "icecream", slot: "hold", name: "Ice cream cone", cost: 110 },
  { id: "mustache", slot: "face", name: "Silly mustache", cost: 120 },
  { id: "pearls", slot: "neck", name: "Pearl necklace", cost: 130 },
  { id: "umbrella", slot: "hold", name: "Tiny umbrella", cost: 135 },
  { id: "wand", slot: "hold", name: "Magic wand", cost: 140 },
  { id: "cape", slot: "neck", name: "Superhero cape", cost: 150 },
];

/* Mermaid reward ladder: lifetime stars only go up, Capy and the mermaid share one star pool.
   160-250: a small prize about every 10 stars; 250-500: every 15-20; big milestones at 200/250/300/400/500. */
const MITEMS: MItem[] = [
  { id: "mermaid", slot: "friend", name: MERMAID_NAME + " the Mermaid", cost: 160, big: true },
  { id: "h_pink", slot: "hair", name: "Pink", cost: 160, color: "#F472B6" },
  { id: "h_purple", slot: "hair", name: "Purple", cost: 160, color: "#8B5CF6" },
  { id: "h_blue", slot: "hair", name: "Blue", cost: 160, color: "#3B82F6" },
  { id: "h_gold", slot: "hair", name: "Gold", cost: 160, color: "#FACC15" },
  { id: "h_red", slot: "hair", name: "Red", cost: 160, color: "#DC2626" },
  { id: "h_black", slot: "hair", name: "Black", cost: 160, color: "#1F1B24" },
  { id: "h_brown", slot: "hair", name: "Brown", cost: 160, color: "#7C4A21" },
  { id: "h_teal", slot: "hair", name: "Teal", cost: 160, color: "#0D9488" },
  { id: "m_shellcrown", slot: "mhead", name: "Shell crown", cost: 170 },
  { id: "m_pearls", slot: "mneck", name: "Mermaid pearls", cost: 180 },
  { id: "m_starfish", slot: "mhead", name: "Starfish clip", cost: 190 },
  { id: "seahorse", slot: "pet", name: "Seahorse pet", cost: 200, big: true },
  { id: "m_sparkletail", slot: "mtail", name: "Sparkly tail", cost: 210 },
  { id: "m_bubblewand", slot: "mhold", name: "Bubble wand", cost: 220 },
  { id: "h_rainbow", slot: "hair", name: "Rainbow", cost: 230 },
  { id: "m_shellnecklace", slot: "mneck", name: "Seashell necklace", cost: 240 },
  { id: "ocean", slot: "scene", name: "Ocean map", cost: 250, big: true },
  { id: "h_galaxy", slot: "hair", name: "Galaxy", cost: 265 },
  { id: "m_tiara", slot: "mhead", name: "Pearl tiara", cost: 280 },
  { id: "dolphin", slot: "pet", name: "Dolphin friend", cost: 300, big: true },
  { id: "m_rainbowtail", slot: "mtail", name: "Rainbow tail", cost: 315 },
  { id: "m_treasure", slot: "mhold", name: "Treasure chest", cost: 330 },
  { id: "h_cotton", slot: "hair", name: "Cotton candy", cost: 345 },
  { id: "m_seaglass", slot: "mneck", name: "Sea glass necklace", cost: 360 },
  { id: "m_goldtail", slot: "mtail", name: "Golden tail", cost: 380 },
  { id: "castle", slot: "scene", name: "Coral castle", cost: 400, big: true },
  { id: "h_sunset", slot: "hair", name: "Sunset", cost: 415 },
  { id: "m_moon", slot: "mhead", name: "Moon clip", cost: 430 },
  { id: "m_conch", slot: "mhold", name: "Shell trumpet", cost: 450 },
  { id: "h_silver", slot: "hair", name: "Silver", cost: 465, color: "#CBD5E1" },
  { id: "m_gem", slot: "mneck", name: "Ocean gem necklace", cost: 480 },
  { id: "m_queen", slot: "mhead", name: "Mermaid Queen crown", cost: 500, big: true },
];
/* Path prizes (batch 4, Dec 2026). They unlock by reaching a level in a new path, NOT by stars, so every existing
   star threshold and unlock is untouched. Appended after ITEMS/MITEMS so save-code positions never shift. */
type PItem = { id: string; slot: Slot | MSlot; name: string; cost: number; path: Mode; level: number };
const NEW_MODES: Mode[] = ["shape", "measure"];
/* Order is part of the save format: the first 6 are from batch 4, the rest are appended (batch 5). One prize every 5 levels. */
const PITEMS: PItem[] = [
  { id: "garden_hat", slot: "hat", name: "Garden hat", cost: 0, path: "shape", level: 5 },
  { id: "m_flowercrown", slot: "mhead", name: "Flower crown", cost: 0, path: "shape", level: 15 },
  { id: "watering_can", slot: "hold", name: "Watering can", cost: 0, path: "shape", level: 20 },
  { id: "tape_scarf", slot: "neck", name: "Measuring tape", cost: 0, path: "measure", level: 5 },
  { id: "m_sparkleruler", slot: "mhold", name: "Sparkle ruler", cost: 0, path: "measure", level: 15 },
  { id: "clock_medal", slot: "neck", name: "Clock medal", cost: 0, path: "measure", level: 20 },
  { id: "shape_glasses", slot: "face", name: "Shape glasses", cost: 0, path: "shape", level: 10 },
  { id: "leaf_necklace", slot: "neck", name: "Leaf necklace", cost: 0, path: "shape", level: 25 },
  { id: "sunflower_hat", slot: "hat", name: "Sunflower hat", cost: 0, path: "shape", level: 30 },
  { id: "bee_buddy", slot: "hold", name: "Bee buddy", cost: 0, path: "shape", level: 35 },
  { id: "shape_scarf", slot: "neck", name: "Patchwork scarf", cost: 0, path: "shape", level: 40 },
  { id: "tulips", slot: "hold", name: "Tulip bunch", cost: 0, path: "shape", level: 45 },
  { id: "shape_crown", slot: "hat", name: "Shape crown", cost: 0, path: "shape", level: 50 },
  { id: "big_pencil", slot: "hold", name: "Big pencil", cost: 0, path: "measure", level: 10 },
  { id: "coin_purse", slot: "hold", name: "Coin purse", cost: 0, path: "measure", level: 25 },
  { id: "explorer_hat", slot: "hat", name: "Explorer hat", cost: 0, path: "measure", level: 30 },
  { id: "magnifier", slot: "hold", name: "Magnifying glass", cost: 0, path: "measure", level: 35 },
  { id: "hourglass", slot: "hold", name: "Hourglass", cost: 0, path: "measure", level: 40 },
  { id: "smart_glasses", slot: "face", name: "Round glasses", cost: 0, path: "measure", level: 45 },
  { id: "measure_crown", slot: "hat", name: "Measure crown", cost: 0, path: "measure", level: 50 },
];
function isCapySlot(s: string): boolean {
  return s === "hat" || s === "face" || s === "neck" || s === "hold";
}
const ALL_IDS: string[] = ITEMS.map((i) => i.id).concat(MITEMS.map((i) => i.id)).concat(PITEMS.map((i) => i.id));
/* Positions used by save codes for the worn slots: the old lists first, new prizes appended. */
const CAPY_ALL: Array<{ id: string }> = (ITEMS as Array<{ id: string }>).concat(PITEMS.filter((p) => isCapySlot(p.slot)));
const M_ALL: Array<{ id: string }> = (MITEMS as Array<{ id: string }>).concat(PITEMS.filter((p) => !isCapySlot(p.slot)));
const MSLOT_META: { [k: string]: { title: string; emoji: string } } = {
  mhead: { title: "Head", emoji: "👑" },
  mneck: { title: "Necklace", emoji: "📿" },
  mtail: { title: "Tail", emoji: "🧜" },
  mhold: { title: "Hold", emoji: "🫧" },
};
const MSLOTS: Array<"mhead" | "mneck" | "mtail" | "mhold"> = ["mhead", "mneck", "mtail", "mhold"];

const SLOT_META: { [K in Slot]: { title: string; emoji: string } } = {
  hat: { title: "Hats", emoji: "🎩" },
  face: { title: "Face", emoji: "😎" },
  neck: { title: "Neck", emoji: "🎀" },
  hold: { title: "Hold", emoji: "🎈" },
};

const MODE_META: {
  [K in Mode]: { title: string; blurb: string; emoji: string };
} = {
  add: { title: "Pond Picnic", emoji: "➕", blurb: "Add, and split big sums into long boats and little capys." },
  sub: { title: "Swim Away", emoji: "➖", blurb: "Take away to find how many are left." },
  missing: { title: "Hidden Snack", emoji: "❓", blurb: "Find the missing number in a fact." },
  place: { title: "Ten Boats", emoji: "🧱", blurb: "Build and split numbers: tens (long boats) and ones (little capys)." },
  compare: { title: "Bigger Capy", emoji: "⚖️", blurb: "Which is bigger? Use <, =, or >." },
  skip: { title: "Hop Path", emoji: "🦘", blurb: "Skip count and find what comes next." },
  story: { title: "Capy Stories", emoji: "📖", blurb: "Solve a short capybara word problem." },
  shape: { title: "Shape Garden", emoji: "🌱", blurb: "Shapes, patterns, number rules, and fractions in 50 small levels." },
  measure: { title: "Capy Measures", emoji: "📏", blurb: "Length, time, money, graphs, and area in 50 small levels." },
};
const WORD_META = { title: "Word Pond", emoji: "🔤", blurb: "Listen to the word, then tap it. Reading practice!" };
const SIGHT_META = { title: "Sight Words", emoji: "🃏", blurb: "Read the word. Peek or Hear Word if you need a hint. Then Got it or Try again." };
/* 50-word Sight Words deck. Keep this exact order. Same list as src/sight_words.json. */
const SIGHT_WORDS: string[] = [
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
const SIGHT_FONT = "Andika, 'Andika New Basic', 'Chalkboard SE', 'Comic Sans MS', 'Arial Rounded MT Bold', ui-rounded, sans-serif";
const SIGHT_CACHE_KEY = "capy_sight_words_cache_v1";
const SIGHT_WORDS_URL = "https://read.sneezypenguin.com/api/capy/sight-words";
const SIGHT_FETCH_MS = 3000;
const SIGHT_AUTH_KEY = "capy_auth_token_v1";
const SIGHT_PROMPT_KEY = "capy_sight_signin_prompt_v1";
const SIGHT_API_BASE = "https://read.sneezypenguin.com";
const SIGHT_SYNC_PUSH_MS = 10000;
const SIGHT_SYNC_CHUNK = 200;
const SIGHT_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
let ACTIVE_SIGHT_WORDS: string[] = SIGHT_WORDS.slice();

function normalizeSightWord(value: unknown): string {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function sightDeck(): string[] {
  return ACTIVE_SIGHT_WORDS;
}

function setActiveSightWords(words: string[]): string[] {
  const next: string[] = [];
  const seen: { [w: string]: boolean } = {};
  for (let i = 0; i < words.length; i++) {
    const w = normalizeSightWord(words[i]);
    if (!w || seen[w]) continue;
    seen[w] = true;
    next.push(w);
  }
  ACTIVE_SIGHT_WORDS = next.length ? next : SIGHT_WORDS.slice();
  return ACTIVE_SIGHT_WORDS;
}

function mergeDynamicSightWords(baseWords: string[], payload: unknown): string[] {
  const base = Array.isArray(baseWords) && baseWords.length ? baseWords.slice() : SIGHT_WORDS.slice();
  if (!payload || typeof payload !== "object") return base.slice();
  const data = payload as { words?: unknown; removed?: unknown };
  const removed: { [w: string]: boolean } = {};
  const removedList = Array.isArray(data.removed) ? data.removed : [];
  for (let i = 0; i < removedList.length; i++) {
    const w = normalizeSightWord(removedList[i]);
    if (w) removed[w] = true;
  }
  const incoming = Array.isArray(data.words) ? data.words : [];
  const active: { word: string; priority: number; order: number }[] = [];
  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i] as { word?: unknown; priority?: unknown } | string;
    const raw = item && typeof item === "object" ? item.word : item;
    const w = normalizeSightWord(raw);
    if (!w || removed[w]) continue;
    const priority = item && typeof item === "object" && typeof item.priority === "number" && isFinite(item.priority) ? item.priority : 0;
    active.push({ word: w, priority, order: i });
  }
  active.sort((a, b) => (b.priority !== a.priority ? b.priority - a.priority : a.order - b.order));
  const out: string[] = [];
  const seen: { [w: string]: boolean } = {};
  const pushWord = (word: string) => {
    const w = normalizeSightWord(word);
    if (!w || removed[w] || seen[w]) return;
    seen[w] = true;
    out.push(w);
  };
  for (let i = 0; i < active.length; i++) {
    if (active[i].priority > 0) pushWord(active[i].word);
  }
  for (let i = 0; i < base.length; i++) pushWord(base[i]);
  for (let i = 0; i < active.length; i++) {
    if (active[i].priority <= 0) pushWord(active[i].word);
  }
  return out.length ? out : base.slice();
}

function isSightPayload(payload: unknown): payload is { version?: unknown; words?: unknown; removed?: unknown } {
  if (!payload || typeof payload !== "object") return false;
  const data = payload as { words?: unknown; removed?: unknown };
  return Array.isArray(data.words) || Array.isArray(data.removed);
}

function readSightWordsCache(): { version?: unknown; words?: unknown; removed?: unknown } | null {
  try {
    const s = storage();
    if (!s) return null;
    const raw = s.getItem(SIGHT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isSightPayload(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function writeSightWordsCache(payload: { version?: unknown; words?: unknown; removed?: unknown }): void {
  try {
    const s = storage();
    if (!s || !isSightPayload(payload)) return;
    s.setItem(
      SIGHT_CACHE_KEY,
      JSON.stringify({
        version: payload.version || "",
        words: Array.isArray(payload.words) ? payload.words : [],
        removed: Array.isArray(payload.removed) ? payload.removed : [],
      })
    );
  } catch (e) {
    /* storage unavailable */
  }
}

function applyCachedOrBaseSightWords(): string[] {
  const cached = readSightWordsCache();
  if (cached) return setActiveSightWords(mergeDynamicSightWords(SIGHT_WORDS, cached));
  ACTIVE_SIGHT_WORDS = SIGHT_WORDS.slice();
  return ACTIVE_SIGHT_WORDS;
}

/* ============ Trivia ============
   Change TRIVIA_ROUND and TRIVIA_STAR_AT to retune a round later.
   Each topic is a list of [emoji, question, correct answer, wrong answer].
   Append questions, or append a whole topic. Saves store a level number, not
   question numbers, so older saves (with no trivia yet) still load. */
const TRIVIA_ROUND = 5;
const TRIVIA_STAR_AT = 3;
const TRIVIA_META = { title: "Capy Trivia", emoji: "💡" };

type TriviaRaw = [string, string, string, string];
type TriviaTopic = { id: string; title: string; emoji: string; questions: TriviaRaw[] };
type TriviaCard = { emoji: string; prompt: string; options: [string, string]; correct: 0 | 1 };

const TRIVIA_TOPICS: TriviaTopic[] = [
  {
    id: "animals",
    title: "Animals",
    emoji: "🐾",
    questions: [
      ["🐶", "What sound does a dog make?", "Woof", "Moo"],
      ["🐱", "A baby cat is called a...", "Kitten", "Calf"],
      ["🐘", "An elephant's long nose is called a...", "Trunk", "Tail"],
      ["🐧", "Penguins are birds that can...", "Swim", "Drive a car"],
      ["🐄", "The milk we drink often comes from a...", "Cow", "Lion"],
      ["🐸", "A baby frog is a...", "Tadpole", "Chick"],
      ["🐝", "Bees make...", "Honey", "Milk"],
      ["🦇", "Many bats rest by...", "Hanging upside down", "Swimming on their backs"],
      ["🐢", "A turtle's shell is...", "Hard", "Soft like a pillow"],
      ["🦉", "An owl is a...", "Bird", "Fish"],
    ],
  },
  {
    id: "dinosaurs",
    title: "Dinosaurs",
    emoji: "🦕",
    questions: [
      ["🦖", "Tyrannosaurus rex walked on...", "Two legs", "Four legs"],
      ["🦕", "Apatosaurus ate mostly...", "Plants", "Pizza"],
      ["🦴", "Dinosaurs lived...", "Long, long ago", "In our houses today"],
      ["🥚", "Many dinosaurs hatched from...", "Eggs", "Acorns"],
      ["🦷", "T. rex used its big teeth to eat...", "Meat", "Only grass"],
      ["🦕", "Apatosaurus had a very...", "Long neck", "Pair of wings"],
      ["🪨", "Dinosaur bones found in rock are called...", "Fossils", "Feathers"],
      ["📖", "The word dinosaur means...", "Terrible lizard", "Tiny fish"],
      ["🐦", "Birds today are related to...", "Dinosaurs", "Sharks"],
      ["🦕", "Stegosaurus had plates along its...", "Back", "Feet"],
    ],
  },
  {
    id: "art",
    title: "Art",
    emoji: "🎨",
    questions: [
      ["🎨", "Paint is used to make a...", "Picture", "Sandwich"],
      ["✏️", "A pencil is a tool for...", "Drawing", "Drinking"],
      ["🖼️", "A frame often goes around a...", "Picture", "Bowl of soup"],
      ["🗿", "A statue is a kind of...", "Sculpture", "Song"],
      ["🖍️", "Crayons are made of...", "Wax", "Glass"],
      ["🎭", "A mask is worn on your...", "Face", "Foot"],
      ["🖍️", "The primary paint colors are red, blue, and...", "Yellow", "Black"],
      ["✂️", "A collage is made by...", "Sticking pieces together", "Melting ice"],
      ["🖌️", "A paintbrush is used for...", "Painting", "Combing a cat"],
      ["🖼️", "The Mona Lisa is a famous...", "Painting", "Mountain"],
    ],
  },
  {
    id: "history",
    title: "Long Ago",
    emoji: "🏰",
    questions: [
      ["🏰", "Long ago, a king or queen might live in a...", "Castle", "Cloud"],
      ["🔥", "Long ago, people made fire so they could...", "Cook and stay warm", "Watch television"],
      ["✉️", "Before phones, people sent news in a...", "Letter", "Text message"],
      ["🐴", "Before cars, many people traveled by...", "Horse", "Rocket"],
      ["👑", "A crown is something a ruler might...", "Wear on their head", "Eat for lunch"],
      ["🏺", "Old pots help us learn about people from...", "Long ago", "Next week"],
      ["📚", "History is the story of...", "The past", "Only tomorrow"],
      ["🚂", "The first trains were built...", "Long ago", "This morning"],
      ["🏛️", "A museum keeps old things so we can...", "Look at them", "Eat them"],
      ["📜", "A book can hold a...", "Story", "Puddle"],
    ],
  },
  {
    id: "places",
    title: "Places",
    emoji: "🗺️",
    questions: [
      ["🌍", "The planet we live on is called...", "Earth", "Mars"],
      ["🗺️", "A map shows...", "Places", "Recipes"],
      ["🌊", "Water in the ocean is...", "Salty", "Like milk"],
      ["🏔️", "A mountain is...", "Very high land", "A kind of fish"],
      ["🏝️", "An island has water...", "All the way around it", "Only on top of it"],
      ["🧭", "A compass helps you find...", "Which way is north", "Your favorite color"],
      ["🏜️", "A desert is a place that is very...", "Dry", "Full of ocean waves"],
      ["❄️", "The North Pole is very...", "Cold", "Hot"],
      ["🌍", "Africa is a...", "Continent", "Planet"],
      ["🏞️", "A river is water that...", "Flows along", "Stands still like a rock"],
    ],
  },
  {
    id: "science",
    title: "Science",
    emoji: "🔬",
    questions: [
      ["☀️", "The sun gives us...", "Light and heat", "Milk"],
      ["🌱", "A plant needs water and light so it can...", "Grow", "Drive a car"],
      ["🧲", "A magnet can pick up a...", "Steel paper clip", "Wooden block"],
      ["💧", "Very cold water can turn into...", "Ice", "Sand"],
      ["🌈", "A rainbow can show up when there is sun and...", "Rain", "A dark closet"],
      ["⚡", "Lightning is a giant spark of...", "Electricity", "Orange juice"],
      ["🌡️", "A thermometer tells you the...", "Temperature", "Day of the week"],
      ["💨", "Wind is moving...", "Air", "Rocks"],
      ["🪨", "Rocks come from the...", "Ground", "Bakery"],
      ["🔬", "A scientist learns by looking closely and...", "Trying things out", "Guessing once and stopping"],
    ],
  },
  {
    id: "numbers",
    title: "Numbers",
    emoji: "🔢",
    questions: [
      ["🔺", "How many sides does a triangle have?", "3", "8"],
      ["➕", "What is 1 + 1?", "2", "5"],
      ["✋", "How many fingers are on two hands?", "10", "3"],
      ["⭕", "How many corners does a circle have?", "No corners", "4 corners"],
      ["📅", "Which lasts longer?", "A day", "A minute"],
      ["🔢", "Which number is bigger?", "8", "3"],
      ["🕐", "A round clock face usually has numbers up to...", "12", "2"],
      ["⬛", "The sides of a square are...", "All the same length", "All different lengths"],
      ["🍎", "You have 3 apples and eat 1. How many are left?", "2", "3"],
      ["🔢", "Which number comes right after 9?", "10", "6"],
    ],
  },
  {
    id: "clothes",
    title: "Clothes",
    emoji: "👗",
    questions: [
      ["👟", "Shoes go on your...", "Feet", "Hands"],
      ["🧥", "A coat is for staying...", "Warm", "Hungry"],
      ["👒", "A hat is worn on your...", "Head", "Elbow"],
      ["🧦", "Socks go on your feet, under your...", "Shoes", "Hat"],
      ["👗", "A dress is something you...", "Wear", "Drink"],
      ["☔", "Rain boots help keep feet...", "Dry", "Asleep"],
      ["🧤", "Mittens are worn to keep hands...", "Warm", "Underwater"],
      ["👓", "Glasses help some people...", "See clearly", "Smell flowers"],
      ["🔘", "A button helps clothes...", "Stay closed", "Fly away"],
      ["🧣", "A scarf is usually wrapped around your...", "Neck", "Ankle"],
    ],
  },
  {
    id: "body",
    title: "My Body",
    emoji: "💪",
    questions: [
      ["❤️", "Your heart pumps...", "Blood", "Sand"],
      ["😮", "You breathe air in with your...", "Lungs", "Knees"],
      ["🦷", "Teeth help you...", "Chew food", "Hear a song"],
      ["👁️", "Eyes are for...", "Seeing", "Tasting soup"],
      ["🦴", "Bones help your body...", "Stand and move", "Turn invisible"],
      ["👃", "Your nose is for...", "Smelling", "Hearing a drum"],
      ["👂", "You hear sounds with your...", "Ears", "Elbows"],
      ["😴", "Sleep gives your body time to...", "Rest", "Turn into a rock"],
      ["🍎", "Food gives your body energy so you can...", "Play and grow", "Become a bicycle"],
      ["💪", "Your muscles help you...", "Move", "See in the dark"],
    ],
  },
  {
    id: "space",
    title: "Space",
    emoji: "🚀",
    questions: [
      ["🌍", "Our home in space is the planet...", "Earth", "Saturn"],
      ["🌙", "The moon is bright because light bounces off it from the...", "Sun", "Ocean"],
      ["⭐", "The sun is a...", "Star", "Planet"],
      ["🚀", "A rocket can fly up into...", "Space", "A puddle"],
      ["🪐", "Saturn is famous for its...", "Rings", "Wheels"],
      ["🌞", "Daytime is bright because of the...", "Sun", "Moon"],
      ["🌌", "The night sky is full of...", "Stars", "Fish"],
      ["👨‍🚀", "To go outside a spaceship, an astronaut wears a...", "Spacesuit", "Swimsuit"],
      ["🌕", "The moon travels around...", "Earth", "A tree"],
      ["🔭", "A telescope helps us see things that are...", "Very far away", "Inside a sock"],
    ],
  },
  {
    id: "weather",
    title: "Weather",
    emoji: "⛅",
    questions: [
      ["🌧️", "Rain is water falling from...", "Clouds", "A toaster"],
      ["❄️", "Snow is water that has...", "Frozen", "Caught on fire"],
      ["🌈", "You may see a rainbow when the sun shines through...", "Raindrops", "A closed box"],
      ["💨", "On a windy day you feel moving...", "Air", "Furniture walking by"],
      ["⛈️", "Thunder is the loud sound made by...", "Lightning", "A whisper"],
      ["☁️", "Clouds are made of tiny bits of...", "Water", "Flour"],
      ["☀️", "Summer days are often...", "Warmer", "Made of juice"],
      ["☂️", "An umbrella is handy when it...", "Rains", "Is nap time"],
      ["🍃", "A breeze is a gentle...", "Wind", "Earthquake"],
      ["🌤️", "Weather tells us what it is like...", "Outside", "Inside a shoe"],
    ],
  },
  {
    id: "music",
    title: "Music",
    emoji: "🎵",
    questions: [
      ["🥁", "You play a drum by...", "Hitting it", "Smelling it"],
      ["🎹", "A piano has black and white...", "Keys", "Wings"],
      ["🎸", "A guitar makes music with its...", "Strings", "Wheels"],
      ["🎤", "A song is made of...", "Music", "Soup"],
      ["🎺", "A trumpet is a...", "Musical instrument", "Kind of hat"],
      ["👏", "The beat is the part of music you can...", "Clap along with", "Eat with a spoon"],
      ["🎻", "A violin is often played with a...", "Bow", "Fork"],
      ["🔊", "Loud and quiet are ways to talk about...", "Sound", "Taste"],
      ["🔔", "A bell rings when you...", "Strike it", "Plant it in the garden"],
      ["🎶", "People can make music by...", "Singing", "Sleeping"],
    ],
  },
  {
    id: "food",
    title: "Food",
    emoji: "🍎",
    questions: [
      ["🍎", "An apple is a...", "Fruit", "Rock"],
      ["🍞", "Bread is baked in an...", "Oven", "Lake"],
      ["🥛", "Most drinking milk comes from...", "Cows", "Chickens"],
      ["🥕", "A carrot grows...", "Under the ground", "Up in the clouds"],
      ["🍦", "Ice cream is eaten when it is...", "Cold and frozen", "Bubbling hot"],
      ["🧀", "Cheese is made from...", "Milk", "Sand"],
      ["🍌", "A ripe banana is often...", "Yellow", "Blue"],
      ["🍲", "People usually eat soup with a...", "Spoon", "Shoe"],
      ["💧", "A drink that helps your body is...", "Water", "Glue"],
      ["🌽", "Corn grows on a...", "Plant", "Rock"],
    ],
  },
  {
    id: "ocean",
    title: "Ocean",
    emoji: "🌊",
    questions: [
      ["🐟", "A fish lives in...", "Water", "A bird's nest"],
      ["🐋", "A whale lives in the...", "Ocean", "Desert"],
      ["🏖️", "Many beaches are covered in...", "Sand", "Snow clouds"],
      ["🐙", "An octopus has...", "Eight arms", "Two arms"],
      ["🧂", "Ocean water tastes...", "Salty", "Like apple juice"],
      ["🐚", "Some sea animals grow a hard...", "Shell", "Bicycle"],
      ["🌊", "A wave is moving...", "Water", "Mountains"],
      ["⭐", "A sea star lives in the...", "Ocean", "Sky"],
      ["🪸", "Coral lives in the...", "Ocean", "Snow"],
      ["🐬", "A dolphin breathes...", "Air", "Rocks"],
    ],
  },
];

function triviaBlurb(): string {
  return TRIVIA_ROUND + " short questions on one topic. " + TRIVIA_STAR_AT + " right earns a star.";
}

/* A short round still uses the star line, but never asks for more right answers than there are questions. */
function triviaStarNeed(roundLen: number): number {
  const n = roundLen < 1 ? 1 : roundLen;
  return TRIVIA_STAR_AT < n ? TRIVIA_STAR_AT : n;
}

/* One topic, TRIVIA_ROUND questions, skipping the ones used in the last round of that topic when enough are left. */
function triviaCards(topic: TriviaTopic, avoid: string[]): TriviaCard[] {
  const all = topic.questions;
  const fresh: TriviaRaw[] = [];
  for (let i = 0; i < all.length; i++) if (avoid.indexOf(all[i][1]) < 0) fresh.push(all[i]);
  const pool = fresh.length >= TRIVIA_ROUND ? fresh : all.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = pool[i];
    pool[i] = pool[j];
    pool[j] = t;
  }
  const n = pool.length < TRIVIA_ROUND ? pool.length : TRIVIA_ROUND;
  const out: TriviaCard[] = [];
  for (let i = 0; i < n; i++) {
    const q = pool[i];
    const flip = Math.random() < 0.5;
    const options: [string, string] = flip ? [q[3], q[2]] : [q[2], q[3]];
    out.push({ emoji: q[0], prompt: q[1], options: options, correct: flip ? 1 : 0 });
  }
  return out;
}

function pathTitle(p: Path): string {
  if (p === "word") return WORD_META.title;
  if (p === "trivia") return TRIVIA_META.title;
  return MODE_META[p].title;
}

function rand(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle(arr: Array<number | string>): Array<number | string> {
  const c = arr.slice();
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = c[i];
    c[i] = c[j];
    c[j] = t;
  }
  return c;
}

function findItem(id: string): Item | null {
  for (let i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i];
  for (let i = 0; i < PITEMS.length; i++) if (PITEMS[i].id === id && isCapySlot(PITEMS[i].slot)) return PITEMS[i] as unknown as Item;
  return null;
}

function findPrize(id: string): PItem | null {
  for (let i = 0; i < PITEMS.length; i++) if (PITEMS[i].id === id) return PITEMS[i];
  return null;
}

function prizeNeed(p: PItem): string {
  return MODE_META[p.path].title + " level " + p.level;
}

function unlockText(it: { id: string; cost: number }): string {
  const p = findPrize(it.id);
  return p ? "🔒 Reach " + prizeNeed(p) : "🔒 " + it.cost + " stars to unlock";
}

/* Path prizes won by levels reached (never by stars, and never lost if a level later goes down). */
function gatedFor(levels: Levels): string[] {
  const out: string[] = [];
  for (let i = 0; i < PITEMS.length; i++) if (levels[PITEMS[i].path] >= PITEMS[i].level) out.push(PITEMS[i].id);
  return out;
}

function capyItems(slot: Slot): Item[] {
  return ITEMS.filter((it) => it.slot === slot).concat(PITEMS.filter((p) => p.slot === slot) as unknown as Item[]);
}

function mItemsFor(slot: MSlot): MItem[] {
  return MITEMS.filter((it) => it.slot === slot).concat(PITEMS.filter((p) => p.slot === slot) as unknown as MItem[]);
}

function itemName(id: string): string {
  const it = findItem(id);
  return it ? it.name : "";
}

function isMode(s: string): s is Mode {
  return MODES.indexOf(s as Mode) >= 0;
}

function findReward(id: string): MItem | Item | null {
  const it = findItem(id);
  if (it) return it;
  return findM(id);
}

function findM(id: string): MItem | null {
  for (let i = 0; i < MITEMS.length; i++) if (MITEMS[i].id === id) return MITEMS[i];
  for (let i = 0; i < PITEMS.length; i++) if (PITEMS[i].id === id && !isCapySlot(PITEMS[i].slot)) return PITEMS[i] as unknown as MItem;
  return null;
}

function isPath(s: unknown): s is Path {
  return typeof s === "string" && PATHS.indexOf(s as Path) >= 0;
}

function defaultLevels(): Levels {
  return { add: 1, sub: 1, missing: 1, place: 1, compare: 1, skip: 1, story: 1, word: 1, shape: 1, measure: 1, trivia: 1 };
}

function defaultSave(): Save {
  return {
    stars: 0,
    hat: "none",
    face: "none",
    neck: "none",
    hold: "none",
    unlocked: ["none"],
    levels: defaultLevels(),
    mastered: [],
    tried: [],
    friend: "capy",
    hair: "h_pink",
    mhead: "none",
    mneck: "none",
    mtail: "none",
    mhold: "none",
    seahorse: false,
    dolphin: false,
    ocean: false,
    castle: false,
    words: {},
    wtick: 0,
    last: "add",
    triviaTried: false,
    triviaMastered: false,
    sight: defaultSight(),
  };
}

function clampLevel(n: number): number {
  if (n < 1) return 1;
  if (n > 6) return 6;
  return Math.floor(n);
}

/* Old paths have 6 levels; Shape Garden and Capy Measures have 50 small ones. Trivia has one level per topic. */
function maxLevel(p: Path): number {
  if (p === "shape" || p === "measure") return 50;
  if (p === "trivia") return TRIVIA_TOPICS.length;
  return 6;
}

function clampLevelFor(p: Path, n: number): number {
  const top = maxLevel(p);
  if (!(n >= 1)) return 1;
  return n > top ? top : Math.floor(n);
}

/* Start level for a new path the player has not opened yet: Level 20 (about RIT 170) when any old math path
   is at Level 4 or higher, otherwise Level 1 with the fast warm-up. */
function headStart(levels: Levels): number {
  const old: Mode[] = ["add", "sub", "missing", "place", "compare", "skip", "story"];
  for (let i = 0; i < old.length; i++) if (levels[old[i]] >= 4) return 20;
  return 1;
}

/* Canonical order: "none", then Capy items, then mermaid ladder (so saves and codes compare exactly). */
function canonUnlocked(ids: string[]): string[] {
  const out: string[] = ["none"];
  for (let i = 0; i < ALL_IDS.length; i++) if (ids.indexOf(ALL_IDS[i]) >= 0) out.push(ALL_IDS[i]);
  return out;
}

function unlockedFor(stars: number): string[] {
  const out: string[] = ["none"];
  for (let i = 0; i < ITEMS.length; i++) {
    if (ITEMS[i].cost <= stars) out.push(ITEMS[i].id);
  }
  for (let i = 0; i < MITEMS.length; i++) {
    if (MITEMS[i].cost <= stars) out.push(MITEMS[i].id);
  }
  return out;
}

function slotPick(v: unknown, slot: Slot, unlocked: string[]): string {
  if (typeof v !== "string") return "none";
  const it = findItem(v);
  if (!it || it.slot !== slot) return "none";
  if (unlocked.indexOf(v) < 0) return "none";
  return v;
}

function mPick(v: unknown, slot: MSlot, unlocked: string[]): string {
  if (typeof v !== "string") return "none";
  const it = findM(v);
  if (!it || it.slot !== slot) return "none";
  if (unlocked.indexOf(v) < 0) return "none";
  return v;
}

function clampInt(v: unknown, lo: number, hi: number, dflt: number): number {
  if (typeof v !== "number" || !isFinite(v)) return dflt;
  const n = Math.floor(v);
  return n < lo ? lo : n > hi ? hi : n;
}

/* Keeps every word's due card at or after the current card count (overdue = due now). */
function normWords(words: { [w: string]: WStat }, tick: number): { [w: string]: WStat } {
  const out: { [w: string]: WStat } = {};
  for (let i = 0; i < WORD_LIST.length; i++) {
    const w = WORD_LIST[i];
    const st = words[w];
    if (!st) continue;
    out[w] = { b: st.b, c: st.c, m: st.m, d: Math.min(tick + 31, Math.max(tick, st.d)) };
  }
  return out;
}

function parseSave(raw: string): Save {
  const base = defaultSave();
  try {
    const v = JSON.parse(raw) as { [k: string]: unknown };
    if (!v || typeof v !== "object") return defaultSave();
    if (typeof v.stars === "number" && isFinite(v.stars) && v.stars >= 0) {
      base.stars = Math.min(65535, Math.floor(v.stars));
    }
    if (v.levels && typeof v.levels === "object") {
      const lv = v.levels as { [k: string]: unknown };
      const next = defaultLevels();
      for (let i = 0; i < PATHS.length; i++) {
        const m = PATHS[i];
        const n = lv[m];
        if (typeof n === "number" && isFinite(n)) next[m] = clampLevelFor(m, n);
      }
      /* saves made before batch 5 kept the new paths on a 1-6 scale: map 1..6 -> 1, 6, 11, 16, 21, 26 */
      /* fmt 3 and 4 already store Shape Garden and Capy Measures as levels 1-50. Older saves used 1-6. */
      if (typeof v.fmt !== "number" || v.fmt < 3) {
        for (let i = 0; i < NEW_MODES.length; i++) {
          const m = NEW_MODES[i];
          const k = Math.min(6, next[m]);
          next[m] = 1 + (k - 1) * 5;
        }
      }
      base.levels = next;
    }
    {
      const td: unknown[] = Array.isArray(v.tried) ? (v.tried as unknown[]) : [];
      const hs = headStart(base.levels);
      for (let i = 0; i < NEW_MODES.length; i++) {
        const m = NEW_MODES[i];
        if (td.indexOf(m) < 0 && base.levels[m] === 1) base.levels[m] = hs;
      }
    }
    const u: string[] = ["none"];
    if (Array.isArray(v.unlocked)) {
      for (let i = 0; i < v.unlocked.length; i++) {
        const item = v.unlocked[i];
        if (typeof item === "string" && findReward(item) && u.indexOf(item) < 0) u.push(item);
      }
    }
    const earned = unlockedFor(base.stars).concat(gatedFor(base.levels));
    for (let i = 0; i < earned.length; i++) {
      if (u.indexOf(earned[i]) < 0) u.push(earned[i]);
    }
    base.unlocked = canonUnlocked(u);
    base.hat = slotPick(v.hat, "hat", base.unlocked);
    base.face = slotPick(v.face, "face", base.unlocked);
    base.neck = slotPick(v.neck, "neck", base.unlocked);
    base.hold = slotPick(v.hold, "hold", base.unlocked);
    if (Array.isArray(v.mastered)) {
      const md: Mode[] = [];
      for (let i = 0; i < v.mastered.length; i++) {
        const item = v.mastered[i];
        if (typeof item === "string" && isMode(item) && md.indexOf(item) < 0) md.push(item);
      }
      base.mastered = MODES.filter((m) => md.indexOf(m) >= 0);
    }
    if (Array.isArray(v.tried)) {
      const td: Mode[] = [];
      for (let i = 0; i < v.tried.length; i++) {
        const item = v.tried[i];
        if (typeof item === "string" && isMode(item) && NEW_MODES.indexOf(item) >= 0 && td.indexOf(item) < 0) td.push(item);
      }
      base.tried = MODES.filter((m) => td.indexOf(m) >= 0);
    }
    const hasMermaid = base.unlocked.indexOf("mermaid") >= 0;
    base.friend = v.friend === "mermaid" && hasMermaid ? "mermaid" : "capy";
    const hair = mPick(v.hair, "hair", base.unlocked);
    base.hair = hair === "none" ? "h_pink" : hair;
    base.mhead = mPick(v.mhead, "mhead", base.unlocked);
    base.mneck = mPick(v.mneck, "mneck", base.unlocked);
    base.mtail = mPick(v.mtail, "mtail", base.unlocked);
    base.mhold = mPick(v.mhold, "mhold", base.unlocked);
    const flag = (k: string, id: string): boolean =>
      base.unlocked.indexOf(id) >= 0 && (typeof v[k] === "boolean" ? (v[k] as boolean) : true);
    base.seahorse = flag("seahorse", "seahorse");
    base.dolphin = flag("dolphin", "dolphin");
    base.ocean = flag("ocean", "ocean");
    base.castle = flag("castle", "castle");
    base.wtick = clampInt(v.wtick, 0, 60000, 0);
    if (v.words && typeof v.words === "object") {
      const wv = v.words as { [k: string]: unknown };
      const out: { [w: string]: WStat } = {};
      for (let i = 0; i < WORD_LIST.length; i++) {
        const w = WORD_LIST[i];
        const st = wv[w] as { [k: string]: unknown } | undefined;
        if (!st || typeof st !== "object") continue;
        out[w] = {
          b: clampInt(st.b, 0, 5, 1),
          c: clampInt(st.c, 0, 15, 0),
          m: clampInt(st.m, 0, 15, 0),
          d: clampInt(st.d, 0, 60031, base.wtick),
        };
      }
      base.words = normWords(out, base.wtick);
    }
    base.triviaTried = v.triviaTried === true;
    base.triviaMastered = v.triviaMastered === true;
    /* Sight Words progress (added Dec 2026; older saves start with the first 5 words). */
    base.sight = normalizeSight(v.sight);
    base.last = isPath(v.last) ? v.last : "add";
  } catch (e) {
    return defaultSave();
  }
  return base;
}

function storage(): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem?: (k: string) => void } | null {
  try {
    const w = window as unknown as {
      localStorage?: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem?: (k: string) => void };
    };
    if (!w.localStorage) return null;
    return w.localStorage;
  } catch (e) {
    return null;
  }
}

function loadSave(): Save {
  try {
    applyCachedOrBaseSightWords();
    const s = storage();
    if (!s) return defaultSave();
    const raw = s.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return parseSave(raw);
  } catch (e) {
    return defaultSave();
  }
}

function writeSave(data: Save): void {
  try {
    const s = storage();
    if (!s) return;
    s.setItem(SAVE_KEY, JSON.stringify({ ...data, fmt: 4 }));
  } catch (e) {
    /* storage unavailable */
  }
}

function readCapyAuth(store: { getItem: (k: string) => string | null } | null): { token: string; expiresAt: string; role: string } | null {
  try {
    if (!store) return null;
    const raw = store.getItem(SIGHT_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown; role?: unknown; passphrase?: unknown };
    if (!parsed || typeof parsed.token !== "string" || !parsed.token) return null;
    if (typeof parsed.expiresAt === "string" && Date.parse(parsed.expiresAt) && Date.parse(parsed.expiresAt) < Date.now()) return null;
    return { token: parsed.token, expiresAt: typeof parsed.expiresAt === "string" ? parsed.expiresAt : "", role: typeof parsed.role === "string" ? parsed.role : "" };
  } catch (e) {
    return null;
  }
}

function writeCapyAuth(auth: { token: string; expiresAt: string; role: string } | null): void {
  try {
    const s = storage() as unknown as { setItem: (k: string, v: string) => void; removeItem?: (k: string) => void } | null;
    if (!s) return;
    if (!auth) {
      if (s.removeItem) s.removeItem(SIGHT_AUTH_KEY);
      return;
    }
    s.setItem(SIGHT_AUTH_KEY, JSON.stringify({ token: auth.token, expiresAt: auth.expiresAt || "", role: auth.role || "" }));
  } catch (e) {
    /* storage unavailable */
  }
}

function laterSightIso(a: string, b: string): string {
  if (!a) return b || "";
  if (!b) return a || "";
  return a >= b ? a : b;
}

function mergeSightWordRec(localRec: SightWordRec, remoteRec: unknown): SightWordRec {
  const L = normalizeSightWordRec(localRec);
  const R = normalizeSightWordRec(remoteRec);
  const out = emptySightWordRec();
  out.correct_days = uniqueSightDays(L.correct_days.concat(R.correct_days));
  out.reset_days = uniqueSightDays(L.reset_days.concat(R.reset_days));
  out.demoted_on = uniqueSightDays(L.demoted_on.concat(R.demoted_on));
  out.removed_days = uniqueSightDays(L.removed_days.concat(R.removed_days));
  out.got_it_count = Math.max(L.got_it_count, R.got_it_count);
  out.try_again_count = Math.max(L.try_again_count, R.try_again_count);
  out.hint_count = Math.max(L.hint_count, R.hint_count);
  out.last_seen_at = laterSightIso(L.last_seen_at, R.last_seen_at);
  const replayed = replaySightBox(out, Math.max(L.box, R.box));
  if (out.correct_days.length || out.reset_days.length || out.demoted_on.length) {
    out.box = replayed.box;
    out.lastColdDay = replayed.lastColdDay;
    out.needsReview = replayed.needsReview;
  } else {
    out.box = Math.max(L.box, R.box);
    out.needsReview = L.needsReview || R.needsReview;
  }
  const lastCorrect = out.correct_days.length ? out.correct_days[out.correct_days.length - 1] : "";
  const lastDemote = out.demoted_on.length ? out.demoted_on[out.demoted_on.length - 1] : "";
  if (lastDemote && (!lastCorrect || lastDemote >= lastCorrect) && out.box >= SIGHT_MASTER_BOX) {
    out.box = 2;
    out.needsReview = true;
  }
  if (out.box >= SIGHT_MASTER_BOX) out.needsReview = false;
  return normalizeSightWordRec(out);
}

function mergeRemoteSight(local: SightSave, remote: unknown): SightSave {
  const next = normalizeSight(local);
  if (!remote || typeof remote !== "object") return next;
  const payload = remote as { progress?: unknown; state?: { unlocked_count?: unknown } };
  const words = payload.progress && typeof payload.progress === "object" ? payload.progress as { [w: string]: unknown } : {};
  const keys = Object.keys(words);
  for (let i = 0; i < keys.length; i++) {
    const word = keys[i];
    next.words[word] = mergeSightWordRec(next.words[word] || emptySightWordRec(), words[word]);
  }
  if (payload.state && typeof payload.state.unlocked_count === "number") {
    next.unlockedCount = clampSightUnlocked(Math.max(next.unlockedCount, payload.state.unlocked_count));
  }
  return refreshSightMastered(next);
}

function quiet(): void {
  try {
    const w = window as unknown as { speechSynthesis?: SpeechSynthesis };
    speechSeq += 1;
    lastCancelAt = Date.now();
    if (stallListener) stallListener(false);
    if (w.speechSynthesis) w.speechSynthesis.cancel();
  } catch (e) {
    /* no voice available */
  }
}

/* ---------- Read-aloud (browser speech) ----------
   iPhone/iPad Safari only lets the page speak after a speech call that starts directly inside a tap, and it
   can silently drop a speak() that comes right after cancel(). So:
   - the first tap anywhere speaks a short "Hi!" synchronously (this unlocks speech for the rest of the visit)
   - the current utterance is kept in a module variable (so it is not garbage-collected and onend still fires)
   - cancel() only when something is speaking or queued, then speak() after a short pause
   - resume() before every speak(); the default voice and language are never forced
   - lines that start by themselves (auto prompts) report if the voice never started, so the 🔊 button can pulse */

type SpeechHooks = { onstart?: () => void; onend?: () => void; onerror?: () => void; auto?: boolean };

let currentUtterance: SpeechSynthesisUtterance | null = null;
let currentIsUnlock = false;
let speechSeq = 0;
let lastCancelAt = 0;
let speechStarted = false;
let unlockTries = 0;
let unlockAt = 0;
let speechUnlockWanted = true; /* off on the Trivia screen: Trivia never speaks by itself, only from its own speaker buttons */
let stallListener: ((stalled: boolean) => void) | null = null;

function getSynth(): SpeechSynthesis | null {
  try {
    const w = window as unknown as { speechSynthesis?: SpeechSynthesis };
    return w.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined" ? w.speechSynthesis : null;
  } catch (e) {
    return null;
  }
}

/* Returns false when this device has no speech at all. */
function speakText(text: string, rate: number, hooks: SpeechHooks, unlock?: boolean): boolean {
  const synth = getSynth();
  if (!synth) return false;
  speechSeq += 1;
  const seq = speechSeq;
  const prevWasUnlock = currentIsUnlock;
  let started = false;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    u.pitch = 1.15;
    u.onstart = () => {
      started = true;
      speechStarted = true;
      clearTimeout(stallTimer);
      if (hooks.auto && seq === speechSeq && stallListener) stallListener(false);
      if (hooks.onstart) hooks.onstart();
    };
    u.onend = () => {
      clearTimeout(stallTimer);
      if (currentUtterance === u) currentUtterance = null;
      if (hooks.onend) hooks.onend();
    };
    u.onerror = () => {
      clearTimeout(stallTimer);
      if (currentUtterance === u) currentUtterance = null;
      if (hooks.onerror) hooks.onerror();
    };
    currentUtterance = u;
    currentIsUnlock = !!unlock;
    const go = (): void => {
      if (seq !== speechSeq) return;
      try {
        synth.resume();
        synth.speak(u);
      } catch (e) {
        /* no voice available */
      }
      if (hooks.auto) {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          if (!started && seq === speechSeq && stallListener) stallListener(true);
        }, 1500);
      }
    };
    /* Let the unlock "Hi!" finish instead of cutting it; speak() simply queues behind it. */
    const busy = (synth.speaking || synth.pending) && !(prevWasUnlock && synth.speaking && !synth.pending);
    if (busy) {
      synth.cancel();
      lastCancelAt = Date.now();
      setTimeout(go, 60);
    } else if (Date.now() - lastCancelAt < 100) {
      setTimeout(go, 60); /* a cancel() just happened (for example leaving a screen): give Safari a moment */
    } else {
      go();
    }
  } catch (e) {
    return false;
  }
  return true;
}

function say(text: string, auto?: boolean): void {
  speakText(text, 0.9, { auto: !!auto });
}

let speakToken = 0;

/* Speaks, then calls done() when the voice finishes, or after a fallback timeout if the
   device never reports the end (or has no voice). Only the latest call's done() runs. */
function sayThen(text: string, done: () => void, fallbackMs: number): void {
  speakToken += 1;
  const tok = speakToken;
  let fired = false;
  const fire = (): void => {
    if (fired || tok !== speakToken) return;
    fired = true;
    done();
  };
  setTimeout(fire, fallbackMs);
  const ok = speakText(text, 0.85, {
    auto: true,
    onend: () => setTimeout(fire, 150),
    onerror: () => setTimeout(fire, 700),
  });
  if (!ok) setTimeout(fire, 700);
}

/* One-time unlock: the first tap anywhere speaks a short "Hi!" right inside the tap. We listen for every kind of
   tap/key event (iOS counts touchend and click, not touchstart) and stop once a voice has actually started. */
function installSpeechUnlock(): () => void {
  const events = ["pointerup", "touchend", "click", "keydown"];
  const handler = (ev: Event): void => {
    if (speechStarted || unlockTries >= 3 || !speechUnlockWanted || !getSynth()) return;
    const el = ev.target as Element | null;
    if (el && el.closest && el.closest("[data-quiet]")) return; /* the Trivia buttons: their own speaker buttons unlock speech */
    const now = Date.now();
    if (now - unlockAt < 1500) return;
    unlockAt = now;
    unlockTries += 1;
    speakText("Hi!", 0.9, {}, true);
  };
  events.forEach((ev) => document.addEventListener(ev, handler, true));
  return () => events.forEach((ev) => document.removeEventListener(ev, handler, true));
}

/* Cheerful chime for Sight Words. If Web Audio is missing, skip the sound. */
let sightAudio: AudioContext | null = null;
function playSightChime(): void {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return;
    if (!sightAudio) sightAudio = new AC();
    if (sightAudio.state === "suspended") sightAudio.resume();
    const now = sightAudio.currentTime;
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const osc = sightAudio.createOscillator();
      const gain = sightAudio.createGain();
      osc.type = "sine";
      osc.frequency.value = notes[i];
      const t0 = now + i * 0.07;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.11, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(sightAudio.destination);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }
  } catch (e) {
    /* no audio on this device */
  }
}

function sightPad2(n: number): string {
  return (n < 10 ? "0" : "") + n;
}

function localSightToday(): string {
  const d = new Date();
  return d.getFullYear() + "-" + sightPad2(d.getMonth() + 1) + "-" + sightPad2(d.getDate());
}

function sightNowIso(): string {
  return new Date().toISOString();
}

function uniqueSightDays(list: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(list)) return out;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (typeof d === "string" && SIGHT_DAY_RE.test(d) && out.indexOf(d) < 0) out.push(d);
  }
  out.sort();
  return out;
}

function emptySightWordRec(): SightWordRec {
  return {
    box: 0, lastColdDay: "", lastReviewedDay: "", lastLookDay: "", lastDemoteDay: "",
    correct_days: [], reset_days: [], demoted_on: [], removed_days: [],
    got_it_count: 0, try_again_count: 0, hint_count: 0, last_seen_at: "", needsReview: false,
  };
}

function defaultSight(): SightSave {
  return { deckVersion: SIGHT_DECK_VERSION, unlockedCount: Math.min(SIGHT_START, Math.max(1, sightDeck().length)), words: {}, streak: {}, mastered: [], missed: [], due: [], gotTotal: 0, lastWord: "" };
}

function clampSightUnlocked(n: number): number {
  const deck = sightDeck();
  const start = Math.min(SIGHT_START, Math.max(1, deck.length));
  if (!isFinite(n) || n < start) return start;
  if (n > deck.length) return deck.length;
  return Math.floor(n);
}

function knownSightWord(word: unknown): word is string {
  return typeof word === "string" && sightDeck().indexOf(word) >= 0;
}

function savedSightWord(word: unknown): word is string {
  return typeof word === "string" && word.trim().length > 0;
}

function replaySightBox(rec: SightWordRec, storedBox: number): { box: number; lastColdDay: string; needsReview: boolean } {
  const days = uniqueSightDays(rec.correct_days);
  const resets = uniqueSightDays(rec.reset_days);
  const demotes = uniqueSightDays(rec.demoted_on);
  const events = uniqueSightDays(days.concat(resets).concat(demotes));
  let box = days.length ? 0 : Math.max(0, Math.min(SIGHT_MASTER_BOX, storedBox || 0));
  let lastCold = "";
  let needsReview = false;
  for (let i = 0; i < events.length; i++) {
    const day = events[i];
    if (resets.indexOf(day) >= 0) { box = 0; lastCold = ""; needsReview = false; }
    if (demotes.indexOf(day) >= 0 && box >= SIGHT_MASTER_BOX) { box = 2; needsReview = true; lastCold = day; }
    if (days.indexOf(day) >= 0) {
      if (needsReview && demotes.indexOf(day) >= 0) { /* demotion day cannot re-master */ }
      else if (lastCold !== day) {
        box = Math.min(SIGHT_MASTER_BOX, box + 1);
        lastCold = day;
        if (box >= SIGHT_MASTER_BOX) needsReview = false;
      }
    }
  }
  if (!days.length && demotes.length && storedBox >= SIGHT_MASTER_BOX) { box = 2; needsReview = true; }
  return { box, lastColdDay: lastCold, needsReview };
}

function normalizeSightWordRec(raw: unknown): SightWordRec {
  const src = raw && typeof raw === "object" ? raw as { [k: string]: unknown } : {};
  const rec = emptySightWordRec();
  rec.correct_days = uniqueSightDays(src.correct_days);
  rec.reset_days = uniqueSightDays(src.reset_days);
  rec.demoted_on = uniqueSightDays(src.demoted_on);
  rec.removed_days = uniqueSightDays(src.removed_days);
  rec.got_it_count = typeof src.got_it_count === "number" && isFinite(src.got_it_count) ? Math.max(0, Math.floor(src.got_it_count)) : 0;
  rec.try_again_count = typeof src.try_again_count === "number" && isFinite(src.try_again_count) ? Math.max(0, Math.floor(src.try_again_count)) : 0;
  rec.hint_count = typeof src.hint_count === "number" && isFinite(src.hint_count) ? Math.max(0, Math.floor(src.hint_count)) : 0;
  rec.last_seen_at = typeof src.last_seen_at === "string" ? src.last_seen_at : "";
  rec.lastReviewedDay = typeof src.lastReviewedDay === "string" ? src.lastReviewedDay : "";
  rec.lastLookDay = typeof src.lastLookDay === "string" ? src.lastLookDay : "";
  rec.lastDemoteDay = typeof src.lastDemoteDay === "string" ? src.lastDemoteDay : (rec.demoted_on.length ? rec.demoted_on[rec.demoted_on.length - 1] : "");
  const storedBox = typeof src.box === "number" && isFinite(src.box) ? Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(src.box))) : 0;
  const replayed = replaySightBox(rec, storedBox);
  if (rec.correct_days.length || rec.reset_days.length || rec.demoted_on.length) {
    rec.box = replayed.box;
    rec.lastColdDay = replayed.lastColdDay || (typeof src.lastColdDay === "string" ? src.lastColdDay : "");
    rec.needsReview = replayed.needsReview;
  } else {
    rec.box = storedBox;
    rec.lastColdDay = typeof src.lastColdDay === "string" ? src.lastColdDay : "";
    rec.needsReview = src.needsReview === true;
  }
  if (rec.box >= SIGHT_MASTER_BOX) rec.needsReview = false;
  return rec;
}

function sightWordRec(sight: SightSave, word: string): SightWordRec {
  const rec = sight.words && sight.words[word];
  return rec ? normalizeSightWordRec(rec) : emptySightWordRec();
}

function setSightWordRec(sight: SightSave, word: string, rec: SightWordRec): void {
  sight.words[word] = normalizeSightWordRec(rec);
  sight.streak[word] = sight.words[word].box;
}

function refreshSightMastered(sight: SightSave): SightSave {
  const mastered: string[] = [];
  const keys = Object.keys(sight.words || {});
  for (let i = 0; i < keys.length; i++) {
    const w = keys[i];
    if (sightWordRec(sight, w).box >= SIGHT_MASTER_BOX && mastered.indexOf(w) < 0) mastered.push(w);
  }
  sight.mastered = mastered;
  return sight;
}

function migrateSightFromV2(raw: unknown): SightSave {
  const base = defaultSight();
  if (!raw || typeof raw !== "object") return base;
  try {
    const v = raw as { unlockedCount?: unknown; streak?: unknown; mastered?: unknown; missed?: unknown; due?: unknown; gotTotal?: unknown; lastWord?: unknown };
    base.unlockedCount = clampSightUnlocked(typeof v.unlockedCount === "number" ? v.unlockedCount : SIGHT_START);
    if (typeof v.gotTotal === "number" && isFinite(v.gotTotal) && v.gotTotal >= 0) base.gotTotal = Math.floor(v.gotTotal);
    if (Array.isArray(v.missed)) {
      for (let i = 0; i < v.missed.length; i++) {
        const w = v.missed[i];
        if (savedSightWord(w) && base.missed.indexOf(w) < 0) base.missed.push(w);
      }
    }
    const unlocked = sightDeck().slice(0, base.unlockedCount);
    if (Array.isArray(v.due)) {
      for (let i = 0; i < v.due.length; i++) {
        const d = v.due[i] as { word?: unknown; wait?: unknown };
        if (!d || typeof d !== "object" || !knownSightWord(d.word) || unlocked.indexOf(d.word) < 0) continue;
        const wait = typeof d.wait === "number" && isFinite(d.wait) ? Math.max(0, Math.min(3, Math.floor(d.wait))) : 1;
        base.due.push({ word: d.word, wait });
      }
    }
    if (knownSightWord(v.lastWord)) base.lastWord = v.lastWord;
    if (Array.isArray(v.mastered)) {
      for (let i = 0; i < v.mastered.length; i++) {
        const w = v.mastered[i];
        if (!savedSightWord(w)) continue;
        const rec = emptySightWordRec();
        rec.box = SIGHT_MASTER_BOX;
        setSightWordRec(base, w, rec);
      }
    }
    if (v.streak && typeof v.streak === "object") {
      const st = v.streak as { [k: string]: unknown };
      const keys = Object.keys(st);
      for (let i = 0; i < keys.length; i++) {
        const w = keys[i];
        const n = st[w];
        if (!savedSightWord(w) || typeof n !== "number" || !isFinite(n) || n <= 0) continue;
        if (base.words[w] && base.words[w].box >= SIGHT_MASTER_BOX) continue;
        const rec = emptySightWordRec();
        rec.box = Math.min(2, Math.floor(n));
        rec.lastColdDay = "";
        setSightWordRec(base, w, rec);
      }
    }
    return refreshSightMastered(base);
  } catch (e) {
    return base;
  }
}

function normalizeSight(raw: unknown): SightSave {
  try {
    if (!raw || typeof raw !== "object") return defaultSight();
    const v = raw as { deckVersion?: unknown };
    if (v.deckVersion !== SIGHT_DECK_VERSION) return migrateSightFromV2(raw);
    const base = defaultSight();
    const src = raw as {
      unlockedCount?: unknown; words?: unknown; mastered?: unknown; missed?: unknown;
      due?: unknown; gotTotal?: unknown; lastWord?: unknown;
    };
    base.unlockedCount = clampSightUnlocked(typeof src.unlockedCount === "number" ? src.unlockedCount : SIGHT_START);
    const unlocked = sightDeck().slice(0, base.unlockedCount);
    if (src.words && typeof src.words === "object") {
      const words = src.words as { [k: string]: unknown };
      const keys = Object.keys(words);
      for (let i = 0; i < keys.length; i++) {
        if (savedSightWord(keys[i])) setSightWordRec(base, keys[i], normalizeSightWordRec(words[keys[i]]));
      }
    }
    if (Array.isArray(src.mastered)) {
      for (let i = 0; i < src.mastered.length; i++) {
        const w = src.mastered[i];
        if (!savedSightWord(w)) continue;
        const rec = sightWordRec(base, w);
        if (rec.box < SIGHT_MASTER_BOX && rec.demoted_on.length === 0 && rec.reset_days.length === 0) {
          rec.box = SIGHT_MASTER_BOX;
          setSightWordRec(base, w, rec);
        }
      }
    }
    if (Array.isArray(src.missed)) {
      for (let i = 0; i < src.missed.length; i++) {
        const w = src.missed[i];
        if (savedSightWord(w) && base.missed.indexOf(w) < 0) base.missed.push(w);
      }
    }
    if (Array.isArray(src.due)) {
      for (let i = 0; i < src.due.length; i++) {
        const d = src.due[i] as { word?: unknown; wait?: unknown };
        if (!d || typeof d !== "object" || !knownSightWord(d.word) || unlocked.indexOf(d.word) < 0) continue;
        const wait = typeof d.wait === "number" && isFinite(d.wait) ? Math.max(0, Math.min(3, Math.floor(d.wait))) : 1;
        base.due.push({ word: d.word, wait });
      }
    }
    if (typeof src.gotTotal === "number" && isFinite(src.gotTotal) && src.gotTotal >= 0) base.gotTotal = Math.floor(src.gotTotal);
    if (knownSightWord(src.lastWord) && unlocked.indexOf(src.lastWord) >= 0) base.lastWord = src.lastWord;
    return refreshSightMastered(base);
  } catch (e) {
    return migrateSightFromV2(raw);
  }
}

function unlockedSightWords(sight: SightSave): string[] {
  return sightDeck().slice(0, clampSightUnlocked(sight.unlockedCount));
}

function sightMastered(sight: SightSave, word: string): boolean {
  return sightWordRec(sight, word).box >= SIGHT_MASTER_BOX;
}

function sightDayProgressLabel(box: number, needsReview: boolean): string {
  const n = Math.max(0, Math.min(SIGHT_MASTER_BOX, Math.floor(Number(box) || 0)));
  const shapes = [0, 1, 2].map((i) => (i < n ? "■" : "□")).join(" ");
  if (n >= SIGHT_MASTER_BOX) return shapes + "  3/3 days · Mastered";
  if (needsReview) return shapes + "  Needs review · " + n + "/3 days";
  return shapes + "  " + n + "/3 days";
}

function sightSameDayNote(box: number): string {
  if (box >= SIGHT_MASTER_BOX) return "Already counted today!";
  if (box === 2) return "Come back tomorrow for day 3/3";
  if (box === 1) return "Come back tomorrow for day 2/3";
  return "Come back tomorrow for day 1/3";
}

function freshSightHint(): SightHintState {
  return { hintUsed: false, peekOpen: false };
}

function markSightHintUsed(): SightHintState {
  return { hintUsed: true, peekOpen: true };
}

function withoutLastWord(list: string[], last: string): string[] {
  const filtered = list.filter((w) => w !== last);
  return filtered.length ? filtered : list;
}

function pickFromWords(list: string[]): string {
  if (!list.length) return sightDeck()[0] || SIGHT_WORDS[0];
  return list[Math.floor(Math.random() * list.length)];
}

function pickSightWord(sight: SightSave): string {
  const s = normalizeSight(sight);
  const today = localSightToday();
  const unlocked = unlockedSightWords(s);
  const last = s.lastWord || "";
  const dueNow: string[] = [];
  for (let i = 0; i < s.due.length; i++) {
    const d = s.due[i];
    if (d.wait <= 0 && unlocked.indexOf(d.word) >= 0 && dueNow.indexOf(d.word) < 0) dueNow.push(d.word);
  }
  if (dueNow.length) {
    const duePick = dueNow.filter((w) => w !== last);
    if (duePick.length) return pickFromWords(duePick);
    if (unlocked.length === 1) return last;
  }
  const mastered = unlocked.filter((w) => sightMastered(s, w));
  const learning = unlocked.filter((w) => !sightMastered(s, w));
  if (mastered.length && learning.length && Math.random() < SIGHT_REVIEW_RATE) {
    return pickFromWords(withoutLastWord(mastered, last));
  }
  const missedActive = learning.filter((w) => s.missed.indexOf(w) >= 0 && w !== last);
  if (missedActive.length) return pickFromWords(missedActive);
  const coldDue = learning.filter((w) => sightWordRec(s, w).lastColdDay !== today);
  if (coldDue.length) return pickFromWords(withoutLastWord(coldDue, last));
  const pool = learning.length ? learning : unlocked;
  return pickFromWords(withoutLastWord(pool, last));
}

function applySightGotIt(sight: SightSave, word: string, hintUsed?: boolean): { sight: SightSave; stars: number; masteredNow: boolean; newWord: string; note: string; speak: string } {
  const next = normalizeSight(sight);
  if (!knownSightWord(word) || unlockedSightWords(next).indexOf(word) < 0) {
    return { sight: next, stars: 0, masteredNow: false, newWord: "", note: "", speak: "" };
  }
  const today = localSightToday();
  const rec = sightWordRec(next, word);
  rec.lastReviewedDay = today;
  rec.last_seen_at = sightNowIso();
  rec.got_it_count += 1;
  next.gotTotal += 1;
  next.missed = next.missed.filter((w) => w !== word);
  next.due = next.due.filter((d) => d.word !== word);
  let stars = 0;
  let note = "✓ Got it!";
  let speak = "Got it!";
  let masteredNow = false;
  let newWord = "";
  if (hintUsed === true) {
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
    rec.correct_days = uniqueSightDays(rec.correct_days);
    const wasReview = rec.needsReview;
    if (rec.box >= SIGHT_MASTER_BOX) rec.needsReview = false;
    if (prev < SIGHT_MASTER_BOX && rec.box >= SIGHT_MASTER_BOX) {
      masteredNow = true;
      stars += 1;
      note += " ★ Mastered " + word + "! ⭐ Bonus star!";
      speak += " Mastered! Bonus star!";
      if (!wasReview && next.unlockedCount < sightDeck().length) {
        next.unlockedCount += 1;
        newWord = sightDeck()[next.unlockedCount - 1];
        note += " New word unlocked: " + newWord + "!";
        speak += " New word unlocked: " + newWord + "!";
      }
    } else if (rec.box < SIGHT_MASTER_BOX) {
      note += " " + sightDayProgressLabel(rec.box, rec.needsReview);
    }
  } else {
    rec.lastLookDay = today;
    note += " " + sightSameDayNote(rec.box);
    speak += " " + sightSameDayNote(rec.box);
  }
  setSightWordRec(next, word, rec);
  if (next.gotTotal % SIGHT_STAR_EVERY_GOT === 0) {
    stars += 1;
    note += " ⭐ Star!";
    speak += " You got a star!";
  }
  refreshSightMastered(next);
  return { sight: next, stars, masteredNow, newWord, note, speak };
}

function applySightTryAgain(sight: SightSave, word: string, hintUsed?: boolean): { sight: SightSave; speak: string; demoted: boolean } {
  const next = normalizeSight(sight);
  if (!knownSightWord(word) || unlockedSightWords(next).indexOf(word) < 0) return { sight: next, speak: word, demoted: false };
  const today = localSightToday();
  const rec = sightWordRec(next, word);
  rec.try_again_count += 1;
  rec.lastReviewedDay = today;
  rec.last_seen_at = sightNowIso();
  if (next.missed.indexOf(word) < 0) next.missed.push(word);
  const wait = Math.random() < 0.5 ? 1 : 2;
  next.due = next.due.filter((d) => d.word !== word);
  next.due.push({ word, wait });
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
    rec.demoted_on = uniqueSightDays(rec.demoted_on);
    demoted = true;
  } else if (rec.needsReview && rec.box === 2 && rec.lastDemoteDay === today) {
    if (!hinted && firstLook) rec.lastLookDay = today;
  } else if (rec.box < SIGHT_MASTER_BOX) {
    rec.box = 0;
    rec.lastColdDay = "";
    rec.needsReview = false;
    if (rec.reset_days.indexOf(today) < 0) rec.reset_days.push(today);
    rec.reset_days = uniqueSightDays(rec.reset_days);
    if (!hinted && firstLook) rec.lastLookDay = today;
  } else if (!hinted && firstLook) {
    rec.lastLookDay = today;
  }
  setSightWordRec(next, word, rec);
  refreshSightMastered(next);
  return { sight: next, speak: word, demoted };
}

function markSightShown(sight: SightSave, word: string): SightSave {
  const next = normalizeSight(sight);
  const due: SightDue[] = [];
  for (let i = 0; i < next.due.length; i++) {
    if (next.due[i].word === word) continue;
    due.push({ word: next.due[i].word, wait: Math.max(0, next.due[i].wait - 1) });
  }
  next.due = due;
  next.lastWord = word;
  if (knownSightWord(word)) {
    const rec = sightWordRec(next, word);
    rec.lastReviewedDay = localSightToday();
    rec.last_seen_at = sightNowIso();
    setSightWordRec(next, word, rec);
  }
  return refreshSightMastered(next);
}

function markSightHintCount(sight: SightSave, word: string): SightSave {
  const next = normalizeSight(sight);
  if (!knownSightWord(word)) return next;
  const rec = sightWordRec(next, word);
  rec.hint_count += 1;
  rec.last_seen_at = sightNowIso();
  setSightWordRec(next, word, rec);
  return next;
}

/* ---------- Save code: packed bytes -> Crockford base32, version byte + CRC-16 ---------- */

/* Save-code versions: 1 = original (8 paths, 1 mastered byte). 2 = batch 4 (10 paths packed 2 per byte, 2 mastered/tried bytes).
   3 = batch 5 (the 8 old paths packed 2 per byte, then one full byte each for Shape Garden and Capy Measures, levels 1-50).
   4 = trivia (one more level byte, plus two bits on the second mastered byte: bit 16 mastered, bit 32 opened).
   v1, v2, and v3 codes still load. A v3 code simply has no trivia progress yet. */
const CODE_VERSION = 4;
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function crc16(bytes: number[]): number {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function idxOf(list: Array<{ id: string }>, id: string): number {
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return i + 1;
  return 0;
}

function encodeSave(sv: Save): string {
  const b: number[] = [CODE_VERSION];
  const stars = Math.min(65535, sv.stars);
  b.push(stars >> 8, stars & 255);
  for (let i = 0; i < 8; i += 2) b.push((sv.levels[PATHS[i]] << 4) | sv.levels[PATHS[i + 1]]);
  b.push(sv.levels.shape, sv.levels.measure, clampLevelFor("trivia", sv.levels.trivia));
  let mm = 0;
  for (let i = 0; i < 7; i++) if (sv.mastered.indexOf(MODES[i]) >= 0) mm |= 1 << i;
  b.push(mm);
  let mh = 0;
  for (let i = 7; i < MODES.length; i++) {
    if (sv.mastered.indexOf(MODES[i]) >= 0) mh |= 1 << (i - 7);
    if (sv.tried.indexOf(MODES[i]) >= 0) mh |= 1 << (i - 7 + 2);
  }
  /* Bits 0-3 stay Shape Garden / Capy Measures. Trivia uses bit 16 (mastered) and bit 32 (opened). */
  if (sv.triviaMastered) mh |= 16;
  if (sv.triviaTried) mh |= 32;
  b.push(mh);
  const lastIdx = Math.max(0, PATHS.indexOf(sv.last));
  b.push(lastIdx | (sv.friend === "mermaid" ? 16 : 0) | (sv.ocean ? 32 : 0) | (sv.castle ? 64 : 0) | (sv.seahorse ? 128 : 0));
  b.push((Math.max(0, idxOf(MITEMS, sv.hair) - 1) & 63) | (sv.dolphin ? 128 : 0));
  b.push(idxOf(CAPY_ALL, sv.hat), idxOf(CAPY_ALL, sv.face), idxOf(CAPY_ALL, sv.neck), idxOf(CAPY_ALL, sv.hold));
  b.push(idxOf(M_ALL, sv.mhead), idxOf(M_ALL, sv.mneck), idxOf(M_ALL, sv.mtail), idxOf(M_ALL, sv.mhold));
  /* unlocks are earned by stars; only list any extra ones */
  const earned = unlockedFor(sv.stars).concat(gatedFor(sv.levels));
  const extra: number[] = [];
  for (let i = 0; i < sv.unlocked.length; i++) {
    const id = sv.unlocked[i];
    if (id !== "none" && earned.indexOf(id) < 0 && ALL_IDS.indexOf(id) >= 0) extra.push(ALL_IDS.indexOf(id));
  }
  b.push(extra.length);
  for (let i = 0; i < extra.length; i++) b.push(extra[i]);
  const tick = Math.min(65535, sv.wtick);
  b.push(tick >> 8, tick & 255);
  const n = WORD_LIST.length;
  b.push(n);
  const bitmap: number[] = [];
  for (let i = 0; i < Math.ceil(n / 8); i++) bitmap.push(0);
  const stats: number[] = [];
  for (let i = 0; i < n; i++) {
    const st = sv.words[WORD_LIST[i]];
    if (!st) continue;
    bitmap[i >> 3] |= 1 << (i & 7);
    const dd = Math.max(0, Math.min(31, st.d - sv.wtick));
    stats.push((st.b << 5) | dd, (Math.min(15, st.c) << 4) | Math.min(15, st.m));
  }
  for (let i = 0; i < bitmap.length; i++) b.push(bitmap[i]);
  for (let i = 0; i < stats.length; i++) b.push(stats[i]);
  const c = crc16(b);
  b.push(c >> 8, c & 255);
  let bits = 0;
  let val = 0;
  let out = "";
  for (let i = 0; i < b.length; i++) {
    val = (val << 8) | b[i];
    bits += 8;
    while (bits >= 5) {
      out += B32[(val >> (bits - 5)) & 31];
      bits -= 5;
    }
    val &= 255;
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  const groups: string[] = [];
  for (let i = 0; i < out.length; i += 4) groups.push(out.slice(i, i + 4));
  return "CAPY-" + groups.join("-");
}

function decodeSave(code: string): Save | null {
  try {
    let t = String(code).toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (t.indexOf("CAPY") === 0) t = t.slice(4);
    t = t.replace(/O/g, "0").replace(/[IL]/g, "1");
    if (t.length < 20 || t.length > 400) return null;
    const bytes: number[] = [];
    let bits = 0;
    let val = 0;
    for (let i = 0; i < t.length; i++) {
      const d = B32.indexOf(t[i]);
      if (d < 0) return null;
      val = (val << 5) | d;
      bits += 5;
      if (bits >= 8) {
        bytes.push((val >> (bits - 8)) & 255);
        bits -= 8;
      }
      val &= 255;
    }
    /* leftover padding bits must be zero (catches a changed last letter) */
    if (bits >= 5 || (val & ((1 << bits) - 1)) !== 0) return null;
    if (bytes.length < 22) return null;
    const body = bytes.slice(0, bytes.length - 2);
    const c = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
    if (crc16(body) !== c) return null;
    const ver = body[0];
    if (ver < 1 || ver > CODE_VERSION) return null;
    let p = 1;
    const next = (): number => {
      if (p >= body.length) throw new Error("short");
      return body[p++];
    };
    const sv = defaultSave();
    sv.stars = (next() << 8) | next();
    /* v2 packed exactly 10 paths, the list before trivia. Do not use PATHS.length. */
    const nPaths = ver === 2 ? 10 : 8;
    for (let i = 0; i < nPaths; i += 2) {
      const x = next();
      sv.levels[PATHS[i]] = clampLevel(x >> 4);
      sv.levels[PATHS[i + 1]] = clampLevel(x & 15);
    }
    if (ver >= 3) {
      sv.levels.shape = clampLevelFor("shape", next());
      sv.levels.measure = clampLevelFor("measure", next());
    }
    if (ver >= 4) sv.levels.trivia = clampLevelFor("trivia", next());
    const mm = next();
    const mh = ver === 1 ? 0 : next();
    sv.mastered = MODES.filter((m, i) => (i < 7 ? (mm & (1 << i)) !== 0 : (mh & (1 << (i - 7))) !== 0));
    sv.tried = MODES.filter((m, i) => i >= 7 && (mh & (1 << (i - 7 + 2))) !== 0);
    if (ver >= 4) {
      sv.triviaMastered = (mh & 16) !== 0;
      sv.triviaTried = (mh & 32) !== 0;
    }
    const f1 = next();
    sv.last = PATHS[Math.min(PATHS.length - 1, f1 & 15)];
    const f2 = next();
    const item = (list: Array<{ id: string }>, k: number): string => (k > 0 && k <= list.length ? list[k - 1].id : "none");
    const hat = item(CAPY_ALL, next());
    const face = item(CAPY_ALL, next());
    const neck = item(CAPY_ALL, next());
    const hold = item(CAPY_ALL, next());
    const mhead = item(M_ALL, next());
    const mneck = item(M_ALL, next());
    const mtail = item(M_ALL, next());
    const mhold = item(M_ALL, next());
    const ne = next();
    const u = unlockedFor(sv.stars);
    for (let i = 0; i < ne; i++) {
      const k = next();
      if (k < ALL_IDS.length && u.indexOf(ALL_IDS[k]) < 0) u.push(ALL_IDS[k]);
    }
    sv.wtick = (next() << 8) | next();
    const n = next();
    const bitmap: number[] = [];
    for (let i = 0; i < Math.ceil(n / 8); i++) bitmap.push(next());
    const words: { [w: string]: WStat } = {};
    for (let i = 0; i < n; i++) {
      if ((bitmap[i >> 3] & (1 << (i & 7))) === 0) continue;
      const x = next();
      const y = next();
      if (i < WORD_LIST.length) words[WORD_LIST[i]] = { b: Math.min(5, x >> 5), c: y >> 4, m: y & 15, d: sv.wtick + (x & 31) };
    }
    if (p !== body.length) return null;
    /* run it through the normal save checks so a code can never load anything invalid */
    const raw = {
      ...sv,
      unlocked: u,
      hat, face, neck, hold, mhead, mneck, mtail, mhold,
      hair: (f2 & 63) < MITEMS.length ? MITEMS[f2 & 63].id : "h_pink",
      friend: f1 & 16 ? "mermaid" : "capy",
      ocean: (f1 & 32) !== 0,
      castle: (f1 & 64) !== 0,
      seahorse: (f1 & 128) !== 0,
      dolphin: (f2 & 128) !== 0,
      words,
      fmt: ver >= 4 ? 4 : ver >= 3 ? 3 : 0,
    };
    return parseSave(JSON.stringify(raw));
  } catch (e) {
    return null;
  }
}

function codePreview(sv: Save): string {
  const parts = ["Progress: " + sv.stars + " stars", pathTitle(sv.last) + " L" + sv.levels[sv.last]];
  const seen = Object.keys(sv.words).length;
  if (seen > 0) parts.push(seen + " Word Pond words");
  if (sv.unlocked.indexOf("mermaid") >= 0) parts.push(MERMAID_NAME + " the Mermaid unlocked");
  if (sv.sight && sv.sight.unlockedCount > SIGHT_START) {
    parts.push("Sight Words " + sv.sight.unlockedCount + " / " + sightDeck().length);
  }
  return parts.join(", ");
}

/* ---------- Word Pond: spaced repetition + look-alike choices ---------- */

const WORD_GAPS = [1, 2, 4, 7, 12, 20];

function wordStat(sv: Save, w: string): WStat {
  const st = sv.words[w];
  if (st) return st;
  return { b: SHAKY_WORDS.indexOf(w) >= 0 ? 0 : 1, c: 0, m: 0, d: sv.wtick };
}

function wordWeight(sv: Save, w: string, tickAhead: number): number {
  const st = wordStat(sv, w);
  const base = [8, 5, 3, 2, 1, 1][Math.min(5, st.b)];
  return base * (st.d <= sv.wtick + tickAhead ? 3 : 1);
}

function pickWordRound(sv: Save, n: number): string[] {
  const out: string[] = [];
  for (let k = 0; k < n; k++) {
    const pool: string[] = [];
    const weights: number[] = [];
    for (let i = 0; i < WORD_LIST.length; i++) {
      const w = WORD_LIST[i];
      if (out.length > 0 && out[out.length - 1] === w) continue;
      if (out.filter((x) => x === w).length >= 2) continue;
      pool.push(w);
      weights.push(wordWeight(sv, w, k));
    }
    let total = 0;
    for (let i = 0; i < weights.length; i++) total += weights[i];
    let r = Math.random() * total;
    let pick = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        pick = pool[i];
        break;
      }
    }
    out.push(pick);
  }
  return out;
}

function wordChoices(w: string, level: number): string[] {
  const bad = (HOMOPHONES[w] || []).map((x) => x.toLowerCase());
  const ok = (x: string): boolean => x !== w && bad.indexOf(x.toLowerCase()) < 0;
  const looks = (shuffle((LOOKALIKES[w] || []).slice()) as string[]).filter(ok);
  const nLook = level <= 2 ? 2 : 3;
  const set: string[] = [w];
  for (let i = 0; i < looks.length && set.length < 1 + nLook; i++) if (set.indexOf(looks[i]) < 0) set.push(looks[i]);
  const others = (shuffle(WORD_LIST.slice()) as string[]).filter(
    (x) => ok(x) && x[0].toLowerCase() !== w[0].toLowerCase(),
  );
  for (let i = 0; i < others.length && set.length < 4; i++) if (set.indexOf(others[i]) < 0) set.push(others[i]);
  for (let i = 0; i < looks.length && set.length < 4; i++) if (set.indexOf(looks[i]) < 0) set.push(looks[i]);
  return shuffle(set) as string[];
}

function applyWordResult(sv: Save, w: string, firstTry: boolean): Save {
  const st = wordStat(sv, w);
  const tick = Math.min(60000, sv.wtick + 1);
  const b = firstTry ? Math.min(5, st.b + 1) : 0;
  const nst: WStat = {
    b,
    c: Math.min(15, st.c + (firstTry ? 1 : 0)),
    m: Math.min(15, st.m + (firstTry ? 0 : 1)),
    d: tick + WORD_GAPS[b],
  };
  const words = { ...sv.words, [w]: nst };
  return { ...sv, wtick: tick, words: normWords(words, tick) };
}

function wordGroup(sv: Save, w: string): "solid" | "learning" | "shaky" | "new" {
  const st = sv.words[w];
  if (!st) return "new";
  if (st.b >= 4) return "solid";
  if (st.b === 0) return "shaky";
  return "learning";
}

/* ---------- Reward ladder helpers ---------- */

function nextPrize(stars: number): { cost: number; id: string; label: string } | null {
  let best: { cost: number; id: string; label: string } | null = null;
  const all: Array<{ id: string; cost: number; name: string; slot: string }> = (ITEMS as Array<{ id: string; cost: number; name: string; slot: string }>).concat(MITEMS);
  for (let i = 0; i < all.length; i++) {
    const it = all[i];
    if (it.cost > stars && (!best || it.cost < best.cost)) best = { cost: it.cost, id: it.id, label: it.name };
  }
  return best;
}

function ladderRows(): Array<{ cost: number; text: string; big: boolean }> {
  const rows: Array<{ cost: number; text: string; big: boolean }> = [];
  for (let i = 0; i < MITEMS.length; i++) {
    const it = MITEMS[i];
    if (it.slot === "hair" && it.cost === 160) continue;
    const text =
      it.id === "mermaid"
        ? it.name + " + 8 free hair colors"
        : it.id === "m_queen"
          ? it.name + " + trophy, big celebration"
          : it.slot === "hair"
            ? it.name + " hair"
            : it.name;
    rows.push({ cost: it.cost, text, big: !!it.big });
  }
  return rows;
}

function nearbyChoices(answer: number, lo: number, hi: number): Array<number | string> {
  const set: number[] = [answer];
  let guard = 0;
  while (set.length < 4 && guard < 40) {
    guard += 1;
    const n = answer + rand(-8, 8);
    if (n >= lo && n <= hi && set.indexOf(n) < 0) set.push(n);
  }
  let fill = lo;
  while (set.length < 4 && fill <= hi) {
    if (set.indexOf(fill) < 0) set.push(fill);
    fill += 1;
  }
  return shuffle(set);
}

function pickChoices(answer: number, likely: number[], lo: number, hi: number): Array<number | string> {
  const set: number[] = [answer];
  const pool = shuffle(likely.slice());
  for (let i = 0; i < pool.length && set.length < 4; i++) {
    const n = pool[i] as number;
    if (n >= lo && n <= hi && set.indexOf(n) < 0) set.push(n);
  }
  const rest = nearbyChoices(answer, lo, hi);
  for (let i = 0; i < rest.length && set.length < 4; i++) {
    const n = rest[i] as number;
    if (set.indexOf(n) < 0) set.push(n);
  }
  return shuffle(set);
}

function addPair(level: number, wantRegroup: boolean): { a: number; b: number } {
  if (level <= 1) {
    const a = rand(1, 9);
    const b = rand(1, Math.max(1, 10 - a));
    return { a, b };
  }
  if (level <= 2) {
    const a = rand(2, 18);
    const b = rand(1, Math.max(1, 20 - a));
    return { a, b };
  }
  const aOnes = wantRegroup ? rand(1, 9) : rand(0, 8);
  const bOnes = wantRegroup ? rand(10 - aOnes, 9) : rand(0, 9 - aOnes);
  const maxTens = level >= 6 ? 9 : level >= 5 ? 8 : 6;
  const aTens = rand(1, maxTens);
  const bTens = rand(level >= 4 ? 1 : 0, Math.max(0, maxTens - aTens));
  return { a: aTens * 10 + aOnes, b: bTens * 10 + bOnes };
}

function subPair(level: number): { a: number; b: number } {
  if (level <= 1) {
    const a = rand(2, 10);
    return { a, b: rand(1, a - 1) };
  }
  if (level <= 2) {
    const a = rand(6, 20);
    return { a, b: rand(1, a - 1) };
  }
  const wantRegroup = level >= 5;
  const aOnes = wantRegroup ? rand(0, 8) : rand(1, 9);
  const bOnes = wantRegroup ? rand(aOnes + 1, 9) : rand(0, aOnes);
  const aTens = rand(level >= 6 ? 3 : 2, level >= 6 ? 9 : 7);
  const bTens = rand(1, aTens - 1);
  return { a: aTens * 10 + aOnes, b: bTens * 10 + bOnes };
}

function mkPart(
  prompt: string,
  speak: string,
  answer: number | string,
  kind: QKind,
  choices: Array<number | string>,
  hint1: string,
  hint2: string,
  done?: string,
): Part {
  return { prompt, speak, answer, kind, choices, hint1, hint2, done: done ? done : "" };
}

function oneQ(mode: Mode, part: Part): Q {
  return { mode, prompt: part.prompt, parts: [part], helpParts: [], visuals: [], reveal: 0, board: -1, guided: false, art: null, tag: "" };
}

function boatsWord(n: number): string {
  return n + (n === 1 ? " long boat" : " long boats");
}

function capysWord(n: number): string {
  return n + (n === 1 ? " little capy" : " little capys");
}

function describe(n: number): string {
  return n + " has " + boatsWord(Math.floor(n / 10)) + " and " + capysWord(n % 10) + ".";
}

function vis(n: number, showCounts: boolean): Visual {
  return { label: String(n), tens: Math.floor(n / 10), ones: n % 10, showCounts };
}

/* ---------- Pond Picnic (add) ---------- */

function splitParts(a: number, b: number, kind: QKind): Part[] {
  const ta = Math.floor(a / 10) * 10;
  const tb = Math.floor(b / 10) * 10;
  const oa = a % 10;
  const ob = b % 10;
  const tens = ta + tb;
  const ones = oa + ob;
  const total = a + b;
  const big = Math.max(oa, ob);
  const small = Math.min(oa, ob);
  const onesHint2 =
    ones >= 10 && big < 10
      ? "Make a ten first: " + big + " needs " + (10 - big) + " more to make 10."
      : "Start at " + big + " and count on " + small + ".";
  const p1 = mkPart(
    "Step 1 · Add the long boats (tens): " + ta + " + " + tb + " = ?",
    "Step 1. Add the long boats. What is " + ta + " plus " + tb + "?",
    tens,
    kind,
    pickChoices(tens, [tens + 10, tens - 10, tens + 20, ta / 10 + tb / 10], 0, 99),
    "Add just the long boats: " + boatsWord(ta / 10) + " and " + boatsWord(tb / 10) + ".",
    "Each long boat is 10. Count the long boats by tens: 10, 20, 30…",
    "Long boats (tens): " + ta + " + " + tb + " = " + tens,
  );
  const p2 = mkPart(
    "Step 2 · Add the little capys (ones): " + oa + " + " + ob + " = ?",
    "Step 2. Add the little capys. What is " + oa + " plus " + ob + "?",
    ones,
    kind,
    pickChoices(ones, [ones + 1, ones - 1, ones + 2, ones + 10], 0, 19),
    "Add just the little capys: " + oa + " and " + ob + ".",
    onesHint2,
    "Little capys (ones): " + oa + " + " + ob + " = " + ones,
  );
  const p3hint1 =
    ones >= 10
      ? ones + " is 10 and " + (ones - 10) + ". Add the 10 to " + tens + " first, then count on " + (ones - 10) + "."
      : "Start at " + tens + " and count on " + ones + ".";
  const p3 = mkPart(
    "Step 3 · Put them together: " + tens + " + " + ones + " = ?",
    "Step 3. Put them together. What is " + tens + " plus " + ones + "?",
    total,
    kind,
    pickChoices(total, [total + 10, total - 10, total + 1, total - 1], 0, 99),
    p3hint1,
    "Count on from " + tens + " one little capy at a time.",
    "Together: " + tens + " + " + ones + " = " + total,
  );
  return [p1, p2, p3];
}

function makeAdd(level: number, streak: number): Q {
  if (level <= 2) {
    const pair = addPair(level, false);
    const answer = pair.a + pair.b;
    return oneQ(
      "add",
      mkPart(
        pair.a + " + " + pair.b + " = ?",
        "What is " + pair.a + " plus " + pair.b + "?",
        answer,
        "choice",
        nearbyChoices(answer, 0, 20),
        "Start at " + Math.max(pair.a, pair.b) + " and count on " + Math.min(pair.a, pair.b) + " more.",
        level <= 1 ? "Hold up fingers for each number, then count them all." : "Make a ten first, then add what is left.",
      ),
    );
  }
  if (level === 3) {
    const ta = rand(1, 8);
    const tb = rand(1, 9 - ta);
    const a = ta * 10;
    const b = tb * 10;
    const answer = a + b;
    const q = oneQ(
      "add",
      mkPart(
        a + " + " + b + " = ?",
        "What is " + a + " plus " + b + "?",
        answer,
        "choice",
        pickChoices(answer, [answer + 10, answer - 10, ta + tb, answer + 20], 0, 99),
        boatsWord(ta) + " and " + boatsWord(tb) + " make how many long boats?",
        "Each long boat is 10. Count all the long boats by tens: 10, 20, 30…",
      ),
    );
    q.visuals = [vis(a, true), vis(b, true)];
    return q;
  }
  const carry = level >= 6 && rand(0, 2) > 0;
  let a = 0;
  let b = 0;
  if (carry) {
    const oa = rand(1, 9);
    const ob = rand(10 - oa, 9);
    const ta = rand(1, 7);
    const tb = rand(1, 8 - ta);
    a = ta * 10 + oa;
    b = tb * 10 + ob;
  } else {
    const ta = rand(1, 8);
    const tb = rand(1, 9 - ta);
    let oa = rand(0, 9);
    let ob = rand(0, 9 - oa);
    if (oa === 0 && ob === 0) {
      oa = rand(1, 8);
      ob = rand(1, 9 - oa);
    }
    a = ta * 10 + oa;
    b = tb * 10 + ob;
  }
  const total = a + b;
  const kind: QKind = level <= 4 ? "choice" : "number";
  const steps = splitParts(a, b, kind);
  const guided = level <= 4 || streak === 0;
  const prompt = a + " + " + b + " = ?";
  const q: Q = {
    mode: "add",
    prompt,
    parts: steps,
    helpParts: [],
    visuals: [vis(a, true), vis(b, true)],
    reveal: 0,
    board: -1,
    guided,
    art: null,
    tag: "",
  };
  if (!guided) {
    q.parts = [
      mkPart(
        prompt,
        "What is " + a + " plus " + b + "?",
        total,
        kind,
        pickChoices(total, [total + 10, total - 10, total + 1], 0, 99),
        "Split it! Add the long boats (tens) first, then the little capys (ones). Tap ✂️ Split it for steps.",
        "Long boats: " + Math.floor(a / 10) * 10 + " + " + Math.floor(b / 10) * 10 + ". Little capys: " + (a % 10) + " + " + (b % 10) + ". Then put them together.",
      ),
    ];
    q.helpParts = steps;
    q.reveal = 1;
  }
  return q;
}

/* ---------- Ten Boats (place) ---------- */

function buildChoices(t: number, o: number): Array<number | string> {
  const n = t * 10 + o;
  return pickChoices(n, [o * 10 + t, n + 10, n - 10, n + 1, n - 1], 0, 99);
}

function digitChoices(ans: number, other: number): Array<number | string> {
  return pickChoices(ans, [other, ans + 1, ans - 1, ans + 2], 0, 9);
}

function makePlace(level: number): Q {
  const r = rand(1, 100);
  let flavor = "build";
  if (level === 2) flavor = r <= 50 ? "build" : "split";
  else if (level === 3) flavor = r <= 35 ? "build" : "split";
  else if (level === 4) flavor = r <= 25 ? "build" : r <= 65 ? "split" : "pair";
  else if (level === 5) flavor = r <= 20 ? "build" : r <= 55 ? "split" : "pair";
  else if (level >= 6) flavor = r <= 15 ? "build" : r <= 40 ? "split" : r <= 75 ? "pair" : "digit";

  if (flavor === "build") {
    const t = rand(level <= 1 ? 0 : 1, level <= 1 ? 5 : 9);
    const o = rand(0, 9);
    const n = t * 10 + o;
    const prompt =
      "Capy stacked " + t + " tens (long boats) and " + o + " ones (little capys). What number is that?";
    const q = oneQ(
      "place",
      mkPart(
        prompt,
        "Capy stacked " + boatsWord(t) + " and " + capysWord(o) + ". What number is that?",
        n,
        level <= 2 ? "choice" : "number",
        buildChoices(t, o),
        t === 0
          ? "There are no long boats, so just count the little capys."
          : "Each long boat is 10. Count the long boats by tens: 10, 20, 30…",
        "After the long boats, count on the little capys one at a time.",
      ),
    );
    q.visuals = [{ label: "", tens: t, ones: o, showCounts: true }];
    return q;
  }

  if (flavor === "split") {
    const t = rand(1, 9);
    const o = rand(0, 9);
    const n = t * 10 + o;
    const kind: QKind = "choice";
    const p1 = mkPart(
      "How many tens (long boats) are in " + n + "?",
      "How many long boats, the tens, are in " + n + "?",
      t,
      kind,
      digitChoices(t, o),
      "Count the long boats in the picture. Each long boat is 10.",
      "In a two-digit number, the first digit counts the long boats (tens).",
      n + " has " + t + " tens (" + boatsWord(t) + ")",
    );
    const p2 = mkPart(
      "How many ones (little capys) are in " + n + "?",
      "How many little capys, the ones, are in " + n + "?",
      o,
      kind,
      digitChoices(o, t),
      "Count the little capys in the picture. Each little capy is 1.",
      "In a two-digit number, the last digit counts the little capys (ones).",
      n + " has " + o + " ones (" + capysWord(o) + ")",
    );
    return {
      mode: "place",
      prompt: "Split " + n + " into tens (long boats) and ones (little capys).",
      parts: [p1, p2],
      helpParts: [],
      visuals: [{ label: String(n), tens: t, ones: o, showCounts: false }],
      reveal: level >= 5 ? 1 : 0,
      board: -1,
      guided: true,
      art: null,
      tag: "",
    };
  }

  if (flavor === "pair") {
    const t = rand(1, 9);
    const o = rand(1, 9);
    const n = t * 10 + o;
    const answer = t * 10 + " + " + o;
    const cands: string[] = [
      t + " + " + o,
      o * 10 + " + " + t,
      t * 10 + " + " + o * 10,
      (t >= 9 ? t * 10 - 10 : t * 10 + 10) + " + " + o,
      t * 10 + " + " + (o >= 9 ? o - 1 : o + 1),
    ];
    const set: Array<number | string> = [answer];
    for (let i = 0; i < cands.length && set.length < 4; i++) {
      const c = cands[i];
      const sum = c.split(" + ").reduce((acc, s) => acc + parseInt(s, 10), 0);
      if (sum !== n && set.indexOf(c) < 0) set.push(c);
    }
    const q = oneQ(
      "place",
      mkPart(
        n + " = ? + ?  Which pair makes " + n + "?",
        "Which two numbers make " + n + "? The tens, long boats, plus the ones, little capys.",
        answer,
        "choice",
        shuffle(set),
        "Split it: the long boats (tens) make one number and the little capys (ones) make the other.",
        n + " has " + boatsWord(t) + ". How much are " + boatsWord(t) + " worth? Each is 10.",
      ),
    );
    q.prompt = n + " = ? + ?";
    q.parts[0].prompt = "Which pair makes " + n + "? (tens + ones)";
    q.visuals = [{ label: String(n), tens: t, ones: o, showCounts: false }];
    q.reveal = level >= 5 ? 1 : 0;
    return q;
  }

  const t = rand(1, 9);
  const o = rand(0, 9);
  const n = t * 10 + o;
  const askTens = rand(0, 9) < 7;
  const q = oneQ(
    "place",
    mkPart(
      askTens
        ? "What digit is in the tens place of " + n + "? (The tens place counts the long boats.)"
        : "What digit is in the ones place of " + n + "? (The ones place counts the little capys.)",
      askTens
        ? "What digit is in the tens place of " + n + "? The tens place counts the long boats."
        : "What digit is in the ones place of " + n + "? The ones place counts the little capys.",
      askTens ? t : o,
      "choice",
      askTens ? digitChoices(t, o) : digitChoices(o, t),
      askTens ? "The tens place is the first digit. It counts the long boats." : "The ones place is the last digit. It counts the little capys.",
      askTens ? "Look at the long boats under the number. How many are there?" : "Look at the little capys under the number. How many are there?",
    ),
  );
  q.board = n;
  return q;
}

/* ---------- Bigger Capy (compare) ---------- */

function twoDistinctDigits(lo: number, hi: number): { x: number; y: number } {
  const x = rand(lo, hi);
  let y = rand(lo, hi);
  while (y === x) y = rand(lo, hi);
  return { x, y };
}

function comparePair(level: number): { a: number; b: number } {
  const r = rand(1, 100);
  if (level <= 1) {
    if (r <= 15) {
      const a = rand(0, 20);
      return { a, b: a };
    }
    const a = rand(0, 20);
    let b = rand(0, 20);
    while (b === a) b = rand(0, 20);
    return { a, b };
  }
  if (level === 2) {
    if (r <= 10) {
      const a = rand(10, 59);
      return { a, b: a };
    }
    if (r <= 25) {
      const d = twoDistinctDigits(1, 5);
      return { a: d.x * 10 + d.y, b: d.y * 10 + d.x };
    }
    if (r <= 60) {
      const t = rand(1, 5);
      const d = twoDistinctDigits(0, 9);
      return { a: t * 10 + d.x, b: t * 10 + d.y };
    }
    const a = rand(10, 59);
    let b = rand(10, 59);
    while (b === a) b = rand(10, 59);
    return { a, b };
  }
  if (r <= 10) {
    const a = rand(10, 99);
    return { a, b: a };
  }
  if (r <= 45) {
    const d = twoDistinctDigits(1, 9);
    return { a: d.x * 10 + d.y, b: d.y * 10 + d.x };
  }
  if (r <= 75) {
    const t = rand(1, 9);
    const d = twoDistinctDigits(0, 9);
    return { a: t * 10 + d.x, b: t * 10 + d.y };
  }
  if (level >= 4) {
    const t = rand(1, 8);
    const a = t * 10 + rand(6, 9);
    const b = (t + 1) * 10 + rand(0, 3);
    return rand(0, 1) === 0 ? { a, b } : { a: b, b: a };
  }
  const a = rand(10, 99);
  let b = rand(10, 99);
  while (b === a) b = rand(10, 99);
  return { a, b };
}

function biggestTriple(): number[] {
  if (rand(0, 1) === 0) {
    const d = twoDistinctDigits(1, 9);
    let z = rand(0, 9);
    while (z === d.y) z = rand(0, 9);
    return [d.x * 10 + d.y, d.y * 10 + d.x, d.x * 10 + z];
  }
  const t = rand(1, 9);
  const o1 = rand(0, 9);
  let o2 = rand(0, 9);
  while (o2 === o1) o2 = rand(0, 9);
  let o3 = rand(0, 9);
  while (o3 === o1 || o3 === o2) o3 = rand(0, 9);
  const third = rand(0, 1) === 0 ? t * 10 + o3 : (t === 1 ? 2 : t - 1) * 10 + o3;
  const out = [t * 10 + o1, t * 10 + o2, third];
  if (out[2] === out[0] || out[2] === out[1]) out[2] = t * 10 + o3;
  return out;
}

function makeCompare(level: number): Q {
  const biggestChance = level >= 6 ? 40 : level >= 5 ? 30 : 0;
  if (rand(1, 100) <= biggestChance) {
    const nums = biggestTriple();
    const order = shuffle(nums) as number[];
    const answer = Math.max(nums[0], nums[1], nums[2]);
    const q = oneQ(
      "compare",
      mkPart(
        "Tap the biggest number.",
        "Tap the biggest number: " + order[0] + ", " + order[1] + ", or " + order[2] + ".",
        answer,
        "choice",
        order,
        "Compare the long boats (tens) first. The most long boats wins.",
        describe(order[0]) + " " + describe(order[1]) + " " + describe(order[2]) + " If the long boats tie, compare the little capys.",
      ),
    );
    q.visuals = [vis(order[0], true), vis(order[1], true), vis(order[2], true)];
    q.reveal = 2;
    return q;
  }
  const p = comparePair(level);
  const a = p.a;
  const b = p.b;
  const answer = a < b ? "<" : a > b ? ">" : "=";
  const ta = Math.floor(a / 10);
  const tb = Math.floor(b / 10);
  const hint2 =
    ta === tb
      ? "Both have " + boatsWord(ta) + ", so compare the little capys (ones): " + a + " has " + (a % 10) + " and " + b + " has " + (b % 10) + "."
      : a + " has " + boatsWord(ta) + ". " + b + " has " + boatsWord(tb) + ".";
  const q = oneQ(
    "compare",
    mkPart(
      a + "  ?  " + b,
      "Which sign goes between " + a + " and " + b + "? Less than, equal, or greater than.",
      answer,
      "choice",
      ["<", "=", ">"],
      "Compare the long boats (tens) first.",
      hint2,
    ),
  );
  q.visuals = [vis(a, true), vis(b, true)];
  q.reveal = 2;
  return q;
}

/* ---------- other paths (unchanged logic) ---------- */

function makeSub(level: number): Q {
  const pair = subPair(level);
  const answer = pair.a - pair.b;
  return oneQ(
    "sub",
    mkPart(
      pair.a + " − " + pair.b + " = ?",
      "What is " + pair.a + " minus " + pair.b + "?",
      answer,
      level <= 2 ? "choice" : "number",
      nearbyChoices(answer, 0, 200),
      "Start at " + pair.a + " and count back " + pair.b + ".",
      "Think of the related addition fact: " + pair.b + " + ? = " + pair.a + ".",
    ),
  );
}

function makeMissing(level: number): Q {
  const useSub = level >= 4 && rand(0, 1) === 1;
  const kind: QKind = level <= 2 ? "choice" : "number";
  let prompt = "";
  let speak = "";
  let answer = 0;
  let hint1 = "";
  let hint2 = "";
  if (useSub) {
    const pair = subPair(Math.max(1, level - 1));
    const missingLeft = rand(0, 1) === 0;
    if (missingLeft) {
      prompt = "? − " + pair.b + " = " + (pair.a - pair.b);
      speak = "What number minus " + pair.b + " equals " + (pair.a - pair.b) + "?";
      answer = pair.a;
      hint1 = "This is a take-away fact. The starting number is the whole.";
      hint2 = "Add " + pair.b + " and " + (pair.a - pair.b) + " to find the starting number.";
    } else {
      prompt = pair.a + " − ? = " + (pair.a - pair.b);
      speak = pair.a + " minus what number equals " + (pair.a - pair.b) + "?";
      answer = pair.b;
      hint1 = "How many did we take away to get from " + pair.a + " to " + (pair.a - pair.b) + "?";
      hint2 = "Count back from " + pair.a + " until you reach " + (pair.a - pair.b) + ".";
    }
  } else {
    const pair = addPair(Math.max(1, level - 1), level >= 5);
    const missingFirst = rand(0, 1) === 0;
    const sum = pair.a + pair.b;
    if (missingFirst) {
      prompt = "? + " + pair.b + " = " + sum;
      speak = "What number plus " + pair.b + " equals " + sum + "?";
      answer = pair.a;
      hint1 = "What number plus " + pair.b + " makes " + sum + "?";
      hint2 = "Think: " + sum + " minus " + pair.b + " is the missing number.";
    } else {
      prompt = pair.a + " + ? = " + sum;
      speak = pair.a + " plus what number equals " + sum + "?";
      answer = pair.b;
      hint1 = "What do you add to " + pair.a + " to make " + sum + "?";
      hint2 = "Think: " + sum + " minus " + pair.a + " is the missing number.";
    }
  }
  return oneQ("missing", mkPart(prompt, speak, answer, kind, nearbyChoices(answer, 0, 200), hint1, hint2));
}

function makeSkip(level: number): Q {
  const step = level <= 1 ? 2 : level <= 2 ? 5 : level <= 3 ? 10 : level <= 4 ? [2, 5, 10][rand(0, 2)] : [2, 3, 4, 5][rand(0, 3)];
  const start = step * rand(1, level >= 5 ? 8 : 5);
  const seq = [start, start + step, start + 2 * step, start + 3 * step];
  const hide = rand(0, 3);
  const answer = seq[hide];
  const shown: string[] = [];
  for (let i = 0; i < 4; i++) shown.push(i === hide ? "?" : String(seq[i]));
  return oneQ(
    "skip",
    mkPart(
      "Count by " + step + "s:  " + shown.join(", "),
      "Count by " + step + "s. The pattern is " + shown.join(", ") + ". What number is missing?",
      answer,
      "choice",
      nearbyChoices(answer, 0, 200),
      "We add " + step + " each time.",
      hide === 0
        ? "The next number is " + seq[1] + ". Count back " + step + " to find the missing start."
        : "Look at the number before the question mark and add " + step + ".",
    ),
  );
}

function makeStory(level: number): Q {
  const useSub = rand(0, 1) === 1;
  const pair = useSub ? subPair(Math.min(level, 5)) : addPair(Math.min(level, 5), level >= 5);
  const a = pair.a;
  const b = pair.b;
  const addStories = [
    "Capy has " + a + " oranges. A friend gives him " + b + " more. How many oranges does Capy have now?",
    "Capy found " + a + " flowers, then found " + b + " more. How many flowers is that in all?",
    "A puppy buried " + a + " toys, then buried " + b + " more. How many toys were buried?",
    "Capy invited " + a + " friends, and then " + b + " more came. How many friends came in all?",
  ];
  const subStories = [
    "Capy had " + a + " apples and ate " + b + " of them. How many apples are left?",
    "Capy picked " + a + " flowers and gave " + b + " away. How many flowers does he have left?",
    "There were " + a + " capybaras in the pond, and " + b + " swam away. How many are still in the pond?",
    "A friend had " + a + " stickers and used " + b + ". How many stickers are left?",
  ];
  const prompt = useSub ? subStories[rand(0, subStories.length - 1)] : addStories[rand(0, addStories.length - 1)];
  const answer = useSub ? a - b : a + b;
  return oneQ(
    "story",
    mkPart(
      prompt,
      prompt,
      answer,
      level <= 2 ? "choice" : "number",
      nearbyChoices(answer, 0, 200),
      useSub
        ? "This is a take-away story. Start with " + a + " and take away " + b + "."
        : "This is an adding story. Put " + a + " and " + b + " together.",
      useSub ? "Write it as " + a + " − " + b + "." : "Write it as " + a + " + " + b + ".",
    ),
  );
}

/* ============ Batch 4 (Dec 3, 2026): Shape Garden + Capy Measures ============
   Everything is drawn in code. Pictures stand in for words: choices that start with "@" are drawn pictures
   (see ChoiceFace). Nothing here depends on color: shapes, sizes, labels and patterns carry the meaning. */

type Art =
  | { k: "shape"; g: string; mark: "none" | "sides" | "corners" }
  | { k: "seq"; items: string[]; hole: number }
  | { k: "grow"; counts: number[]; hole: number }
  | { k: "scene"; item: string; ref: string; pos: "above" | "below" | "next"; side: "left" | "right" }
  | { k: "balance"; left: string; right: string; tilt: "left" | "right" | "none" }
  | { k: "units"; rows: Array<{ obj: string; n: number }>; unit: string }
  | { k: "graph"; rows: Array<{ g: string; n: number }>; tally: boolean }
  | { k: "clock"; h: number; full: boolean; m?: number; fine?: boolean }
  | { k: "coins"; coins: Array<{ name: string; value: boolean }> }
  | { k: "frac"; shape: string; n: number; shade: number }
  | { k: "fracs"; items: Array<{ shape: string; n: number; shade: number; label: string }> }
  | { k: "nums"; items: Array<number | null>; jumps: string[] }
  | { k: "row"; gs: string[] }
  | { k: "scatter"; items: Array<{ g: string; x: number; y: number; rot: number; s: number }> }
  | { k: "compose"; base: string }
  | { k: "corner"; g: string }
  | { k: "clocks"; a: number[]; b: number[]; hops: number; hopLabel: string }
  | { k: "shop"; tags: Array<{ g: string; price: string }>; have: string[] }
  | { k: "ruler"; unit: "in" | "cm"; max: number; objs: Array<{ o: string; from: number; to: number }> }
  | { k: "bar"; rows: Array<{ g: string; n: number }>; step: number; top: number }
  | { k: "picto"; rows: Array<{ g: string; n: number }>; key: number }
  | { k: "lineplot"; lo: number; hi: number; counts: number[]; label: string }
  | { k: "grid"; cells: string[]; show: "area" | "perim" | "rows" }
  | { k: "rectlab"; w: number; h: number; unit: string; labelAll: boolean };

const SHAPE_NAMES: { [g: string]: string } = {
  circle: "circle", square: "square", triangle: "triangle", rectangle: "rectangle", hexagon: "hexagon",
  pentagon: "pentagon", trapezoid: "trapezoid", rhombus: "rhombus", octagon: "octagon", parallelogram: "parallelogram",
  rtriangle: "triangle", rtrap: "trapezoid", house: "pentagon", smile: "smile",
  cube: "cube", sphere: "sphere", cone: "cone", cylinder: "cylinder",
  star: "star", heart: "heart", moon: "moon", fish: "fish", flower: "flower", leaf: "leaf",
};
const SHAPE_PLURAL: { [g: string]: string } = {
  star: "stars", heart: "hearts", moon: "moons", fish: "fish", flower: "flowers", leaf: "leaves",
};
/* [first hint, second hint]: these describe the shape; they never point at a color or say which picture to tap. */
const SHAPE_HINT: { [g: string]: [string, string] } = {
  circle: ["A circle is perfectly round. It has no corners.", "Look for the round one with no straight sides."],
  square: ["A square has 4 sides that are all the same length.", "Look for 4 corners and 4 sides that are all the same."],
  rectangle: ["A rectangle has 4 corners. Two sides are long and two are short.", "Look for 4 corners with long sides and short sides."],
  triangle: ["A triangle has 3 sides and 3 corners.", "Look for the shape with only 3 corners."],
  hexagon: ["A hexagon has 6 sides.", "Count the sides on each shape. Which has 6?"],
  pentagon: ["A pentagon has 5 sides.", "Count the sides on each shape. Which has 5?"],
  trapezoid: ["A trapezoid has 4 sides. The top is short and the bottom is long.", "Look for 4 sides where the top is shorter than the bottom."],
  rhombus: ["A rhombus has 4 sides that are the same length. It looks like a slanted square, or a diamond.", "Look for the diamond: 4 sides the same, but tilted."],
  octagon: ["An octagon has 8 sides, like a stop sign.", "Count the sides on each shape. Which has 8?"],
  parallelogram: ["A parallelogram has 4 sides. Its opposite sides are the same length and it leans over.", "Look for 4 sides that lean, with two long sides and two short sides."],
  cube: ["A cube has flat square sides, like a dice.", "Look for the solid shape with flat square sides."],
  sphere: ["A sphere is round all over, like a ball.", "Look for the solid shape that is round like a ball."],
  cone: ["A cone has one point on top and a round flat bottom.", "Look for the solid shape with a point on top."],
  cylinder: ["A cylinder has two flat circles, one on top and one on the bottom, like a can.", "Look for the shape that looks like a can."],
};
const SOLIDS: string[] = ["cube", "sphere", "cone", "cylinder"];
const SEQ_GLYPHS: string[] = ["circle", "square", "triangle", "star", "heart", "hexagon", "moon", "fish", "leaf", "flower"];
const POLY_SIDES: { [g: string]: number } = { triangle: 3, square: 4, rectangle: 4, rhombus: 4, trapezoid: 4, pentagon: 5, hexagon: 6 };

function pickOne<T>(arr: T[]): T {
  return arr[rand(0, arr.length - 1)];
}

function sampleN<T>(arr: T[], n: number): T[] {
  const c = arr.slice();
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = c[i];
    c[i] = c[j];
    c[j] = t;
  }
  return c.slice(0, n);
}

function gch(g: string, tag?: string): string {
  return "@g:" + g + (tag ? "#" + tag : "");
}

function capFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function listOr(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return words.slice(0, words.length - 1).join(", ") + ", or " + words[words.length - 1];
}

/* Four small numbers close to the answer (kept inside lo..hi), shuffled. */
function closeChoices(answer: number, lo: number, hi: number): Array<number | string> {
  const set: number[] = [answer];
  let reach = 3;
  while (set.length < 4 && reach <= 12) {
    const pool: number[] = [];
    for (let n = answer - reach; n <= answer + reach; n++) if (n >= lo && n <= hi && set.indexOf(n) < 0) pool.push(n);
    const take = sampleN(pool, 4 - set.length);
    for (let i = 0; i < take.length; i++) set.push(take[i]);
    reach += 3;
  }
  return shuffle(set);
}

function artQ(mode: Mode, part: Part, art: Art | null, tag: string): Q {
  const q = oneQ(mode, part);
  q.art = art;
  q.tag = tag;
  return q;
}

/* ---------- Shape Garden ---------- */

function flatPool(level: number): string[] {
  if (level <= 1) return ["circle", "square", "triangle", "rectangle"];
  if (level <= 3) return ["circle", "square", "triangle", "rectangle", "hexagon"];
  return ["circle", "square", "triangle", "rectangle", "hexagon", "trapezoid", "rhombus", "pentagon"];
}

function sgTap(level: number, pool: string[], clue: boolean): Q {
  const target = pickOne(pool);
  const n = level <= 1 ? 3 : 4;
  const others = sampleN(pool.filter((p) => p !== target), n - 1);
  const ids = shuffle([target].concat(others).map((g) => gch(g)));
  const nm = SHAPE_NAMES[target];
  const clues: { [g: string]: string } = { sphere: "a ball", cube: "a dice", cylinder: "a can", cone: "an ice cream cone" };
  const text = clue && clues[target] ? "Tap the shape that looks like " + clues[target] + "." : "Tap the " + nm + ".";
  const h = SHAPE_HINT[target];
  return artQ("shape", mkPart(text, text, gch(target), "choice", ids, h[0], h[1]), null, clue ? "sg:solidclue" : "sg:tap");
}

function sgName(level: number, pool: string[], solid: boolean): Q {
  const target = pickOne(pool);
  const n = level <= 2 ? 3 : 4;
  const names = shuffle([target].concat(sampleN(pool.filter((p) => p !== target), n - 1)).map((g) => capFirst(SHAPE_NAMES[g])));
  const h = SHAPE_HINT[target];
  const say2 = (solid ? "What solid shape is this? " : "What shape is this? ") + listOr(names as string[]) + "?";
  return artQ(
    "shape",
    mkPart(solid ? "What solid shape is this?" : "What shape is this?", say2, capFirst(SHAPE_NAMES[target]), "choice", names, h[0], h[1]),
    { k: "shape", g: target, mark: "none" },
    solid ? "sg:solidname" : "sg:name",
  );
}

function sgOdd(level: number): Q {
  let a: string;
  let b: string;
  if (level >= 5 && rand(0, 1) === 0) {
    const p = sampleN(SOLIDS, 2);
    a = p[0];
    b = p[1];
  } else if (level >= 3) {
    const easy = [["circle", "hexagon"], ["square", "circle"], ["triangle", "rectangle"], ["rectangle", "hexagon"]];
    const hard = [["square", "rhombus"], ["rectangle", "trapezoid"], ["hexagon", "pentagon"], ["triangle", "trapezoid"], ["circle", "hexagon"]];
    const pair = pickOne(level <= 3 ? easy : hard);
    const flip = rand(0, 1) === 1;
    a = flip ? pair[1] : pair[0];
    b = flip ? pair[0] : pair[1];
  } else {
    const p = sampleN(level <= 1 ? ["circle", "square", "triangle", "star", "heart"] : ["circle", "square", "triangle", "rectangle", "star", "heart"], 2);
    a = p[0];
    b = p[1];
  }
  const odd = gch(b, "x");
  const ids = shuffle([gch(a, "1"), gch(a, "2"), gch(a, "3"), odd]);
  return artQ(
    "shape",
    mkPart(
      "Which one is different?",
      "Three of these are the same shape. Which one is different?",
      odd,
      "choice",
      ids,
      "Three shapes match. Find the one that does not.",
      "Look at the corners and the sides. Three shapes have the same ones, and one is not like the others.",
    ),
    null,
    "sg:odd",
  );
}

function sgSides(level: number, what: "sides" | "corners"): Q {
  const pool = level <= 3 ? ["triangle", "square", "rectangle", "hexagon"] : ["triangle", "square", "rectangle", "hexagon", "pentagon", "trapezoid", "rhombus"];
  const g = pickOne(pool);
  const ans = POLY_SIDES[g];
  const word = what === "sides" ? "sides" : "corners";
  const prompt = "How many " + word + " does this shape have?";
  const hint1 =
    what === "sides"
      ? "Count each straight side. Touch each one as you count."
      : "Corners are the pointy places where two sides meet. Touch each one as you count.";
  return artQ(
    "shape",
    mkPart(prompt, prompt, ans, "choice", closeChoices(ans, 3, 8), hint1, "Count one by one and do not skip any. The picture now has a dot on each one to touch."),
    { k: "shape", g, mark: what === "sides" ? "sides" : "corners" },
    "sg:" + what,
  );
}

function sgFind(what: "sides" | "corners"): Q {
  const target = pickOne(Object.keys(POLY_SIDES));
  const n = POLY_SIDES[target];
  const others: string[] = [];
  const pool = sampleN(["circle", "triangle", "square", "pentagon", "hexagon", "rectangle", "rhombus", "trapezoid"], 8);
  const used: number[] = [n];
  for (let i = 0; i < pool.length && others.length < 3; i++) {
    const cnt = pool[i] === "circle" ? 0 : POLY_SIDES[pool[i]];
    if (used.indexOf(cnt) >= 0) continue;
    used.push(cnt);
    others.push(pool[i]);
  }
  const ids = shuffle([target].concat(others).map((g) => gch(g)));
  const text = "Tap the shape with " + n + " " + what + ".";
  return artQ(
    "shape",
    mkPart(
      text,
      text,
      gch(target),
      "choice",
      ids,
      what === "sides" ? "Count the straight sides on each shape." : "Count the corners on each shape.",
      "Touch each side or corner and count out loud. Only one shape has " + n + ".",
    ),
    null,
    "sg:find",
  );
}

const PATTERNS: { [k: string]: number[] } = {
  AB: [0, 1],
  AAB: [0, 0, 1],
  ABB: [0, 1, 1],
  ABC: [0, 1, 2],
  AABB: [0, 0, 1, 1],
};

function sgPattern(kind: string, interior: boolean): Q {
  const unit = PATTERNS[kind];
  const kinds = unit.reduce((m, v) => Math.max(m, v), 0) + 1;
  const toks = sampleN(SEQ_GLYPHS, kinds + 1);
  const period = unit.length;
  const len = interior ? period * 3 : period * 2 + rand(1, period);
  const full: string[] = [];
  for (let i = 0; i < len; i++) full.push(toks[unit[i % period]]);
  let hole = len - 1;
  if (interior) hole = rand(period, len - 2);
  const answer = full[hole];
  const items = full.slice();
  /* keep the first full pattern visible, then ask */
  const used = toks.slice(0, kinds);
  const choiceGs = used.slice();
  const extra = toks[kinds];
  if (choiceGs.length < 3) choiceGs.push(extra);
  else if (rand(0, 1) === 1) choiceGs.push(extra);
  const ids = shuffle(choiceGs.map((g) => gch(g)));
  const unitNames = unit.slice(0, period).map((v) => SHAPE_NAMES[toks[v]]).join(", ");
  const prompt = interior ? "What goes in the empty box?" : "What comes next?";
  return artQ(
    "shape",
    mkPart(
      prompt,
      "Look at the pattern. " + prompt,
      gch(answer),
      "choice",
      ids,
      "Say the pattern out loud from the beginning. Which part repeats?",
      "The part that repeats is: " + unitNames + ". Keep the pattern going.",
    ),
    { k: "seq", items, hole },
    "sg:pattern-" + kind,
  );
}

function sgGrow(level: number): Q {
  const shrink = level >= 6 && rand(0, 2) === 0;
  const d = level <= 4 ? 1 : rand(1, 2);
  const startLo = shrink ? 3 * d + 2 : 1;
  const start = shrink ? rand(startLo, Math.min(10, startLo + 3)) : rand(1, 10 - 3 * d);
  const counts: number[] = [];
  for (let i = 0; i < 4; i++) counts.push(shrink ? start - i * d : start + i * d);
  const ans = counts[3];
  const shown = counts.slice(0, 3).concat([-1]);
  const dir = shrink ? "smaller" : "bigger";
  return artQ(
    "shape",
    mkPart(
      "How many blocks come next?",
      "Look at the towers. How many blocks come next?",
      ans,
      "choice",
      closeChoices(ans, 0, 12),
      "Count the blocks in each tower. Is each tower getting " + dir + "?",
      "Each tower changes by " + d + " block" + (d === 1 ? "" : "s") + " every time.",
    ),
    { k: "grow", counts: shown, hole: 3 },
    shrink ? "sg:shrink" : "sg:grow",
  );
}

function sgPos(level: number): Q {
  const words: Array<{ pos: "above" | "below" | "next"; text: string }> = [
    { pos: "above", text: "⬆ above" },
    { pos: "below", text: "⬇ below" },
    { pos: "next", text: "↔ next to" },
  ];
  const w = pickOne(words);
  const twoGlyphs = level >= 6 && rand(0, 1) === 0;
  const gs = sampleN(["star", "heart", "moon", "fish", "flower", "leaf"], 2);
  const item = gs[0];
  const ref = twoGlyphs ? gs[1] : "box";
  const itemName = SHAPE_NAMES[item];
  const refName = twoGlyphs ? SHAPE_NAMES[ref] : "box";
  const question = "Where is the " + itemName + "? Is it above the " + refName + ", below the " + refName + ", or next to the " + refName + "?";
  return artQ(
    "shape",
    mkPart(
      "Where is the " + itemName + "?",
      question,
      w.text,
      "choice",
      words.map((x) => x.text),
      "Look at where the " + itemName + " is, compared to the " + refName + ".",
      "Above means higher up. Below means lower down. Next to means right beside.",
    ),
    { k: "scene", item, ref, pos: w.pos, side: rand(0, 1) === 0 ? "left" : "right" },
    "sg:position",
  );
}

function sgSolid(level: number): Q {
  const r = rand(1, 100);
  if (r <= 35) {
    const q = sgTap(level, SOLIDS, false);
    q.tag = "sg:solidtap";
    return q;
  }
  if (r <= 65) return sgName(level, SOLIDS, true);
  return sgTap(level, SOLIDS, true);
}

/* ---------- Capy Measures ---------- */

const OBJ_WEIGHT: { [o: string]: number } = { feather: 1, balloon: 1, apple: 3, rock: 5, watermelon: 6, brick: 6 };
const OBJ_NAMES = Object.keys(OBJ_WEIGHT);

function mLen(level: number): Q {
  const horiz = rand(0, 1) === 0;
  const n = level <= 1 ? 2 : 3;
  const vals = sampleN([30, 48, 66, 84, 102], n);
  const pickMax = rand(0, 1) === 0;
  const ans = pickMax ? Math.max.apply(null, vals) : Math.min.apply(null, vals);
  const noun = horiz ? "pencil" : "flower";
  const word = n === 2 ? (pickMax ? (horiz ? "longer" : "taller") : "shorter") : pickMax ? (horiz ? "longest" : "tallest") : "shortest";
  const ids = vals.map((v) => (horiz ? "@len:" + v : "@hgt:" + v));
  const text = "Tap the " + word + " " + noun + ".";
  const q = artQ(
    "measure",
    mkPart(
      text,
      text,
      horiz ? "@len:" + ans : "@hgt:" + ans,
      "choice",
      ids,
      horiz ? "All the pencils start at the same place on the left. Look at where each one ends." : "All the flowers stand on the same ground. Look at the tops.",
      horiz
        ? pickMax
          ? "Find the pencil that reaches the farthest."
          : "Find the pencil that stops first."
        : pickMax
          ? "Find the flower whose top is the highest."
          : "Find the flower whose top is the lowest.",
    ),
    null,
    horiz ? "ms:length" : "ms:height",
  );
  q.parts[0].layout = horiz ? "stack" : "base";
  return q;
}

function mMore(level: number): Q {
  const n = level <= 1 ? 2 : 3;
  const hi = level <= 1 ? 8 : 10;
  const minGap = level <= 1 ? 2 : 1;
  let vals: number[] = [];
  let guard = 0;
  while (guard < 200) {
    guard += 1;
    vals = [];
    for (let i = 0; i < n; i++) vals.push(rand(1, hi));
    let ok = true;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(vals[i] - vals[j]) < minGap) ok = false;
    if (ok) break;
  }
  const most = rand(0, 1) === 0;
  const ans = most ? Math.max.apply(null, vals) : Math.min.apply(null, vals);
  const word = n === 2 ? (most ? "more" : "fewer") : most ? "the most" : "the fewest";
  const ids = vals.map((v, i) => "@grp:" + v + "#" + (i + 1));
  const ansId = ids[vals.indexOf(ans)];
  const text = "Which group has " + word + "?";
  return artQ(
    "measure",
    mkPart(
      text,
      text,
      ansId,
      "choice",
      ids,
      "Count the dots in each group. Touch each dot as you count.",
      "Look at the rows. A longer row means more dots, and a shorter row means fewer.",
    ),
    null,
    "ms:more",
  );
}

function mBalance(level: number): Q {
  let a = pickOne(OBJ_NAMES);
  let b = pickOne(OBJ_NAMES);
  let guard = 0;
  while (Math.abs(OBJ_WEIGHT[a] - OBJ_WEIGHT[b]) < 2 && guard < 80) {
    guard += 1;
    a = pickOne(OBJ_NAMES);
    b = pickOne(OBJ_NAMES);
  }
  const leftHeavy = OBJ_WEIGHT[a] > OBJ_WEIGHT[b];
  const heavy = leftHeavy ? a : b;
  const light = leftHeavy ? b : a;
  if (level <= 2) {
    const ans = leftHeavy ? "⬅ left side" : "right side ➡";
    return artQ(
      "measure",
      mkPart(
        "Which side is heavier?",
        "Look at the balance. Which side is heavier? The left side or the right side?",
        ans,
        "choice",
        ["⬅ left side", "right side ➡"],
        "The heavier side goes down.",
        "Look at which side of the balance is lower.",
      ),
      { k: "balance", left: a, right: b, tilt: leftHeavy ? "left" : "right" },
      "ms:balance-side",
    );
  }
  if (level === 3) {
    const wantLight = rand(0, 1) === 0;
    const ans = "@obj:" + (wantLight ? light : heavy);
    const text = "Which one is " + (wantLight ? "lighter" : "heavier") + "?";
    return artQ(
      "measure",
      mkPart(
        text,
        text,
        ans,
        "choice",
        ["@obj:" + a, "@obj:" + b],
        wantLight ? "The lighter side goes up. Look at which side is higher." : "The heavier side goes down. Look at which side is lower.",
        "Look at the balance and see which side tips down.",
      ),
      { k: "balance", left: a, right: b, tilt: leftHeavy ? "left" : "right" },
      "ms:balance-obj",
    );
  }
  const wantLight = rand(0, 1) === 0;
  const text = "Which one is " + (wantLight ? "lighter" : "heavier") + "?";
  return artQ(
    "measure",
    mkPart(
      text,
      "Think about " + OBJ_NAMES_SPOKEN(a) + " and " + OBJ_NAMES_SPOKEN(b) + ". " + text,
      "@obj:" + (wantLight ? light : heavy),
      "choice",
      ["@obj:" + a, "@obj:" + b],
      "Think about how each one would feel in your hands.",
      "Which one would be harder to lift?",
    ),
    { k: "balance", left: a, right: b, tilt: "none" },
    "ms:balance-think",
  );
}

function OBJ_NAMES_SPOKEN(o: string): string {
  return o === "apple" || o === "feather" ? "an " + (o === "apple" ? "apple" : "feather") : "a " + o;
}

function mUnits(level: number): Q {
  const unit = level >= 3 && rand(0, 1) === 0 ? "capy" : "cube";
  const n = rand(2, level <= 2 ? 6 : 10);
  const obj = pickOne(["pencil", "log"]);
  const uw = unit === "capy" ? "capys" : "cubes";
  const text = "How many " + uw + " long is the " + obj + "?";
  return artQ(
    "measure",
    mkPart(
      text,
      text,
      n,
      "choice",
      closeChoices(n, 1, 12),
      "Count the " + uw + " under the " + obj + ", one at a time.",
      "Touch each " + (unit === "capy" ? "capy" : "cube") + " as you count. The " + obj + " starts at the first one and ends at the last one.",
    ),
    { k: "units", rows: [{ obj, n }], unit },
    "ms:units",
  );
}

function mUnitDiff(level: number): Q {
  const unit = rand(0, 1) === 0 ? "capy" : "cube";
  const hi = level <= 4 ? 9 : 12;
  let a = rand(2, hi);
  let b = rand(2, hi);
  while (a === b) b = rand(2, hi);
  const uw = unit === "capy" ? "capys" : "cubes";
  const longerIsLog = a > b;
  const text = "How many more " + uw + " long is the " + (longerIsLog ? "log" : "pencil") + " than the " + (longerIsLog ? "pencil" : "log") + "?";
  const ans = Math.abs(a - b);
  return artQ(
    "measure",
    mkPart(
      text,
      text,
      ans,
      "choice",
      closeChoices(ans, 1, 12),
      "Count the " + uw + " for the log and for the pencil.",
      "Take the smaller number away from the bigger number to find how many more.",
    ),
    { k: "units", rows: [{ obj: "log", n: a }, { obj: "pencil", n: b }], unit },
    "ms:unitdiff",
  );
}

function mGraph(level: number, tally: boolean): Q {
  const rowsN = level <= 3 ? rand(2, 3) : level <= 5 ? 3 : 4;
  const hi = tally ? (level <= 4 ? 10 : 12) : level <= 3 ? 6 : 8;
  const gs = sampleN(["star", "heart", "moon", "flower", "fish", "leaf"], rowsN);
  let counts: number[] = [];
  let guard = 0;
  while (guard < 300) {
    guard += 1;
    counts = [];
    for (let i = 0; i < rowsN; i++) counts.push(rand(1, hi));
    let ok = true;
    for (let i = 0; i < rowsN; i++) for (let j = i + 1; j < rowsN; j++) if (counts[i] === counts[j]) ok = false;
    if (ok) break;
  }
  const rows = gs.map((g, i) => ({ g, n: counts[i] }));
  const art: Art = { k: "graph", rows, tally };
  const how = tally
    ? "Each group of five is four lines with one line across it. Count by fives, then count the rest."
    : "Touch each picture in the row as you count.";
  const kinds: string[] =
    level <= 3 ? ["count", "most", "fewest"] : level === 4 ? ["more", "total", "count", "most"] : ["more", "total", "more", "fewest", "count"];
  const kind = pickOne(kinds);
  const nameOf = (g: string): string => SHAPE_PLURAL[g] || SHAPE_NAMES[g] + "s";
  if (kind === "count") {
    const r = pickOne(rows);
    const text = "How many " + nameOf(r.g) + " are there?";
    return artQ("measure", mkPart(text, text, r.n, "choice", closeChoices(r.n, 0, 14), how, "Count along the row for the " + nameOf(r.g) + ", one by one."), art, tally ? "ms:tally" : "ms:graph");
  }
  if (kind === "most" || kind === "fewest") {
    const best = rows.slice().sort((x, y) => (kind === "most" ? y.n - x.n : x.n - y.n))[0];
    const text = "Which one has the " + kind + "?";
    return artQ(
      "measure",
      mkPart(text, text, gch(best.g), "choice", shuffle(rows.map((r) => gch(r.g))), "Count each row.", kind === "most" ? "The longest row has the most." : "The shortest row has the fewest."),
      art,
      tally ? "ms:tally" : "ms:graph",
    );
  }
  const two = sampleN(rows, 2);
  if (kind === "more") {
    const big = two[0].n > two[1].n ? two[0] : two[1];
    const small = big === two[0] ? two[1] : two[0];
    const ans = big.n - small.n;
    const text = "How many more " + nameOf(big.g) + " than " + nameOf(small.g) + "?";
    return artQ("measure", mkPart(text, text, ans, "choice", closeChoices(ans, 1, 12), "First count each row. " + how, "Take the smaller number away from the bigger number to find how many more."), art, tally ? "ms:tally" : "ms:graph");
  }
  const ans = two[0].n + two[1].n;
  const text = "How many " + nameOf(two[0].g) + " and " + nameOf(two[1].g) + " are there in all?";
  return artQ("measure", mkPart(text, text, ans, "choice", closeChoices(ans, 2, 26), "Count each row first. " + how, "Put the two numbers together to find how many in all."), art, tally ? "ms:tally" : "ms:graph");
}

function oclock(h: number): string {
  return h + " o’clock";
}

function mClock(level: number): Q {
  const h = rand(1, 12);
  const pickClock = level >= 6 && rand(0, 1) === 0;
  if (!pickClock) {
    const set: number[] = [h];
    if (h !== 12 && rand(0, 2) === 0) set.push(12);
    const pool = sampleN([h - 2, h - 1, h + 1, h + 2, h + 3, h - 3].map((x) => ((x + 11) % 12) + 1), 6);
    for (let i = 0; i < pool.length && set.length < 4; i++) if (set.indexOf(pool[i]) < 0) set.push(pool[i]);
    const names = shuffle(set.map(oclock));
    return artQ(
      "measure",
      mkPart(
        "What time is it?",
        "What time does the clock show? " + listOr((names as string[]).map((s) => s.replace("’", "'"))) + "?",
        oclock(h),
        "choice",
        names,
        "The short, thick hand shows the hour. On the hour, the long hand points straight up.",
        "Find the number that the short hand points to. That number is the hour.",
      ),
      { k: "clock", h, full: level >= 6 || rand(0, 1) === 0 },
      "ms:clock",
    );
  }
  const others = sampleN([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((x) => x !== h), 2);
  const ids = shuffle([h].concat(others).map((x) => "@clock:" + x));
  const text = "Which clock shows " + oclock(h) + "?";
  return artQ(
    "measure",
    mkPart(text, "Which clock shows " + h + " o'clock?", "@clock:" + h, "choice", ids, "Look for the clock where the long hand points straight up.", "Now check the short hand. Which clock has it pointing at " + h + "?"),
    null,
    "ms:clockpick",
  );
}

const COIN_VALUE: { [c: string]: number } = { penny: 1, nickel: 5, dime: 10, quarter: 25, dollar: 100 };

function mCoin(): Q {
  const r = rand(1, 3);
  if (r === 1) {
    const c = pickOne(["penny", "nickel", "dime"]);
    return artQ(
      "measure",
      mkPart(
        "How many cents is a " + c + " worth?",
        "How many cents is a " + c + " worth?",
        COIN_VALUE[c],
        "choice",
        shuffle([1, 5, 10, 25]),
        "Coins are worth different amounts of cents. A small coin can be worth more than a bigger one!",
        "Remember: a penny is the smallest amount, a nickel is more, and a dime is the most of the three coins.",
      ),
      { k: "coins", coins: [{ name: c, value: false }] },
      "ms:coinvalue",
    );
  }
  if (r === 2) {
    const target = pickOne(["penny", "nickel", "dime"]);
    const cents = COIN_VALUE[target];
    return artQ(
      "measure",
      mkPart(
        "Which coin is worth " + cents + (cents === 1 ? " cent?" : " cents?"),
        "Which coin is worth " + cents + (cents === 1 ? " cent?" : " cents?"),
        "@coin:" + target,
        "choice",
        shuffle(["@coin:penny", "@coin:nickel", "@coin:dime"]),
        "Each coin has a name and a different value.",
        "A penny is the smallest amount. A dime is the biggest amount of the three.",
      ),
      null,
      "ms:coinpick",
    );
  }
  const names = ["dime", "nickel", "penny"];
  let coins: string[] = [];
  let total = 0;
  let guard = 0;
  while (guard < 100) {
    guard += 1;
    coins = [];
    total = 0;
    const k = rand(2, 3);
    for (let i = 0; i < k; i++) {
      const c = pickOne(names);
      coins.push(c);
      total += COIN_VALUE[c];
    }
    if (total <= 30 && total >= 6) break;
  }
  coins.sort((x, y) => COIN_VALUE[y] - COIN_VALUE[x]);
  return artQ(
    "measure",
    mkPart(
      "How many cents in all?",
      "Add up the coins. How many cents in all?",
      total,
      "choice",
      closeChoices(total, 2, 40),
      "Each coin shows how many cents it is worth. Start with the biggest.",
      "Count on: start with the biggest number, then add the next coin.",
    ),
    { k: "coins", coins: coins.map((c) => ({ name: c, value: true })) },
    "ms:coinsum",
  );
}
/* ============ Batch 5 (Dec 3, 2026): 50 small levels per new path ============
   Each level is about one RIT point (L1 ~ 150 ... L50 ~ 199). Every level adds one new skill; a round mostly uses the
   newest 5 skills plus about 1 in 4 review questions from earlier skills (made a bit easier), so a level is never a wall.
   Levels 1-10 are a fast warm-up of the kindergarten material. Hints at higher levels lean on pictures. */

const NEW_MAX = 50;

type Skill = { id: string; at: number; gen: (lv: number) => Q };

function shuf<T>(arr: T[]): T[] {
  const c = arr.slice();
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = c[i];
    c[i] = c[j];
    c[j] = t;
  }
  return c;
}

function Qx(mode: Mode, prompt: string, speak: string, answer: number | string, choices: Array<number | string>, h1: string, h2: string, art: Art | null, layout?: "row" | "stack" | "base"): Q {
  const q = artQ(mode, mkPart(prompt, speak, answer, "choice", choices, h1, h2), art, "");
  if (layout) q.parts[0].layout = layout;
  return q;
}

/* answer + up to (n-1) distinct others from pool, shuffled */
function withOthers(ans: number | string, pool: Array<number | string>, n: number): Array<number | string> {
  const out: Array<number | string> = [ans];
  const p = shuf(pool);
  for (let i = 0; i < p.length && out.length < n; i++) if (out.map(String).indexOf(String(p[i])) < 0) out.push(p[i]);
  return shuf(out);
}

/* Numbers near the answer using the question's own step (so wrong choices are believable). */
function nearBy(ans: number, steps: number[], lo: number, hi: number): Array<number | string> {
  const pool: number[] = [];
  for (let i = 0; i < steps.length; i++) {
    pool.push(ans + steps[i], ans - steps[i]);
  }
  return withOthers(ans, pool.filter((x) => x >= lo && x <= hi && x !== ans), 4);
}

function cents(c: number): string {
  if (c < 100) return c + "¢";
  return "$" + Math.floor(c / 100) + "." + (c % 100 < 10 ? "0" : "") + (c % 100);
}

function centsChoices(ans: number, steps: number[]): Array<number | string> {
  const pool: number[] = [];
  for (let i = 0; i < steps.length; i++) pool.push(ans + steps[i], ans - steps[i]);
  const ok = pool.filter((x) => x > 0 && x !== ans);
  const picked = withOthers(ans, ok, 4) as number[];
  return picked.map((x) => cents(x));
}

function tm(h: number, m: number): string {
  return h + ":" + (m < 10 ? "0" : "") + m;
}

function addMin(h: number, m: number, d: number): number[] {
  let t = ((h % 12) * 60 + m + d) % 720;
  if (t < 0) t += 720;
  const hh = Math.floor(t / 60);
  return [hh === 0 ? 12 : hh, t % 60];
}

const NUMW = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const DEN1: { [n: number]: string } = { 2: "half", 3: "third", 4: "fourth", 6: "sixth", 8: "eighth" };
const DENS: { [n: number]: string } = { 2: "halves", 3: "thirds", 4: "fourths", 6: "sixths", 8: "eighths" };

function fracWord(k: number, n: number): string {
  return NUMW[k] + " " + (k === 1 ? DEN1[n] : DENS[n]);
}

function fracCands(k: number, n: number, dens: number[]): Array<{ k: number; n: number }> {
  const out: Array<{ k: number; n: number }> = [];
  for (let i = 0; i < dens.length; i++) for (let j = 1; j < dens[i]; j++) if (j * n !== k * dens[i]) out.push({ k: j, n: dens[i] });
  return out;
}

/* ---------- Shape Garden skills ---------- */

const BASIC4 = ["circle", "square", "triangle", "rectangle"];

function flatFor(lv: number): string[] {
  if (lv < 3) return BASIC4;
  if (lv < 13) return BASIC4.concat(["hexagon"]);
  return BASIC4.concat(["hexagon", "trapezoid", "rhombus", "pentagon"]);
}

function oddLv(lv: number): number {
  return lv < 4 ? 1 : lv < 6 ? 2 : lv < 12 ? 3 : lv < 16 ? 4 : 6;
}

const FSHAPES = ["circle", "rect", "square"];

function fracId(shape: string, n: number, shade: number, eq: boolean, tag: string): string {
  return "@frac:" + shape + ":" + n + ":" + shade + ":" + (eq ? "e" : "u") + "#" + tag;
}

function sgEqual(lv: number): Q {
  const n = pickOne(lv < 18 ? [2] : lv < 30 ? [2, 4] : [2, 3, 4]);
  const notQ = lv >= 22 && rand(0, 2) === 0;
  const sh = sampleN(FSHAPES, 3);
  const target = fracId(sh[0], n, 0, !notQ, "t");
  const others = [fracId(sh[1], n, 0, notQ, "a"), fracId(sh[2], n, 0, notQ, "b")];
  const text = notQ ? "Which one is NOT cut into equal parts?" : "Which one is cut into equal parts?";
  return Qx("shape", text, text, target, shuf([target].concat(others)), "Equal parts are all exactly the same size.", notQ ? "Find the shape where one part is bigger than another." : "Find the shape where every part is the same size as the others.", null);
}

function sgParts(lv: number): Q {
  const n = pickOne(lv < 36 ? [2, 3, 4] : [2, 3, 4, 6, 8]);
  const shape = pickOne(n === 6 || n === 8 ? ["rect", "circle"] : FSHAPES);
  const text = "How many equal parts?";
  return Qx("shape", text, "This shape is cut into equal parts. How many equal parts?", n, closeChoices(n, 2, 9), "Count each part one time.", "Touch each part as you count. Do not count a part twice.", { k: "frac", shape, n, shade: 0 });
}

function sgWhichShows(lv: number, n: number): Q {
  const shape = pickOne(n >= 6 ? ["rect", "circle"] : FSHAPES);
  const wrongN = pickOne([2, 3, 4, 6].filter((x) => x !== n));
  const target = fracId(shape, n, 0, true, "t");
  const others = [fracId(pickOne(FSHAPES), n, 0, false, "a"), fracId(shape === "square" ? "rect" : shape, wrongN, 0, true, "b")];
  const word = DENS[n];
  const text = "Which one shows " + word + "?";
  return Qx("shape", text, text, target, shuf([target].concat(others)), word.charAt(0).toUpperCase() + word.slice(1) + " means " + n + " equal parts.", "Find the shape with " + n + " parts that are all the same size.", null);
}

const SOLID_FACTS: Array<{ q: string; a: string; h: string }> = [
  { q: "Which solid shape has no flat faces?", a: "sphere", h: "A flat face is a flat side it could sit on. Which one is round all over, like a ball?" },
  { q: "Which solid shape has 6 flat faces that are squares?", a: "cube", h: "Think of a dice. Every side is a flat square." },
  { q: "Which solid shape has 1 flat face and a point?", a: "cone", h: "Think of an ice cream cone turned upside down." },
  { q: "Which solid shape has 2 flat faces that are circles?", a: "cylinder", h: "Think of a can: a flat circle on top and one on the bottom." },
];
const SOLID_FACES: { [g: string]: number } = { cube: 6, cylinder: 2, cone: 1, sphere: 0 };

function sgSolidAttr(lv: number): Q {
  if (rand(0, 1) === 0) {
    const f = pickOne(SOLID_FACTS);
    return Qx("shape", f.q, f.q, gch(f.a), shuf(SOLIDS.map((g) => gch(g))), "A flat face is a flat side, like the bottom of a can.", f.h, null);
  }
  const g = pickOne(SOLIDS);
  const text = "How many flat faces does a " + g + " have?";
  return Qx("shape", text, text, SOLID_FACES[g], closeChoices(SOLID_FACES[g], 0, 8), "A flat face is a flat side it could sit on.", "Count the flat sides. Think about the ones you cannot see, too.", { k: "shape", g, mark: "none" });
}

function patSteps(lv: number): number[] {
  if (lv < 21) return [1, 2, 5, 10];
  if (lv < 26) return [2, 5, 10, -1, -2];
  if (lv < 31) return [2, 3, 5, 10, -2, -5, -10];
  if (lv < 40) return [3, 4, 5, 10, -2, -3, -5, -10];
  return [4, 6, 7, 8, 9, 11, 25, -4, -6, -25];
}

function stepWord(d: number): string {
  return d > 0 ? "add " + d : "take away " + -d;
}

function sgNums(lv: number, kind: "next" | "mid" | "rule"): Q {
  const d = pickOne(patSteps(lv));
  const top = lv < 25 ? 50 : lv < 35 ? 100 : 200;
  const len = 5;
  const span = Math.abs(d) * (len - 1);
  let start: number;
  if (lv < 25 && (Math.abs(d) === 5 || Math.abs(d) === 10)) start = Math.abs(d) * rand(0, Math.floor((top - span) / Math.abs(d)));
  else start = rand(0, Math.max(0, top - span));
  if (d < 0) start += span;
  const vals: number[] = [];
  for (let i = 0; i < len; i++) vals.push(start + i * d);
  const jumps = lv >= 30 ? range(len - 1).map(() => (d > 0 ? "+" + d : "−" + -d)) : [];
  if (kind === "rule") {
    const pool = [1, 2, 3, 4, 5, 10, Math.abs(d) + 1, Math.abs(d) - 1].filter((x) => x > 0);
    const opts = pool.map((x) => stepWord(x)).concat(pool.map((x) => stepWord(-x)));
    const ans = stepWord(d);
    return Qx("shape", "What is the rule?", "Look at the numbers: " + vals.join(", ") + ". What is the rule?", ans, withOthers(ans, opts.filter((o) => o !== ans), 4), "Are the numbers getting bigger or smaller?", "Find how much it changes from one number to the next.", { k: "nums", items: vals, jumps: [] });
  }
  const hole = kind === "next" ? len - 1 : rand(1, len - 2);
  const items: Array<number | null> = vals.map((v, i) => (i === hole ? null : v));
  const ans = vals[hole];
  const said = items.map((v) => (v === null ? "blank" : String(v))).join(", ");
  const text = kind === "next" ? "What number comes next?" : "What number is missing?";
  return Qx("shape", text, said + ". " + text, ans, nearBy(ans, [Math.abs(d), 1, 2 * Math.abs(d), 10], 0, 300), "Are the numbers getting bigger or smaller? By how much each time?", lv >= 30 ? "The jumps under the numbers show how much it changes each time." : "Count on (or back) from the number before the box by the same amount.", { k: "nums", items, jumps });
}

const RIDDLES: Array<{ a: string; t: string; at: number }> = [
  { a: "triangle", t: "I have 3 sides and 3 corners. What am I?", at: 0 },
  { a: "square", t: "I have 4 sides that are all the same length and 4 square corners. What am I?", at: 0 },
  { a: "rectangle", t: "I have 4 square corners. Two of my sides are long and two are short. What am I?", at: 0 },
  { a: "circle", t: "I am round and I have no corners. What am I?", at: 0 },
  { a: "hexagon", t: "I have 6 sides and 6 corners. What am I?", at: 0 },
  { a: "pentagon", t: "I have 5 sides and 5 corners. What am I?", at: 24 },
  { a: "trapezoid", t: "I have 4 sides. My top and bottom go the same way, but my top is shorter. What am I?", at: 28 },
  { a: "rhombus", t: "I have 4 sides that are all the same length, but no square corners. What am I?", at: 28 },
  { a: "octagon", t: "I have 8 sides and 8 corners. What am I?", at: 32 },
  { a: "parallelogram", t: "I have 4 sides and no square corners. My opposite sides are the same length and slant the same way. Two sides are long and two are short. What am I?", at: 46 },
];
const RIDDLE_POOL = ["triangle", "square", "rectangle", "circle", "hexagon", "pentagon", "trapezoid", "rhombus", "octagon", "parallelogram"];

function sgRiddle(lv: number): Q {
  const r = pickOne(RIDDLES.filter((x) => x.at <= lv));
  const pool = RIDDLE_POOL.filter((g) => g !== r.a && (RIDDLES.filter((x) => x.a === g)[0].at <= lv + 4));
  const ch = withOthers(gch(r.a), pool.map((g) => gch(g)), 4);
  return Qx("shape", r.t, r.t, gch(r.a), ch, "Read each clue. Count the sides and corners on each shape.", "Check every clue on each shape. Only one shape fits all of them.", null);
}

function sgCount(lv: number): Q {
  const target = pickOne(lv < 30 ? ["triangle", "square", "circle"] : ["triangle", "rectangle", "hexagon", "rhombus"]);
  const n = rand(2, lv < 30 ? 6 : 8);
  const otherPool = ["circle", "square", "triangle", "rectangle", "hexagon", "star", "heart", "pentagon"].filter((g) => g !== target && !(target === "rectangle" && g === "square"));
  const total = Math.min(12, n + rand(3, 5));
  const gs: string[] = [];
  for (let i = 0; i < n; i++) gs.push(target === "triangle" && lv >= 34 && rand(0, 2) === 0 ? "rtriangle" : target);
  while (gs.length < total) gs.push(pickOne(otherPool));
  const cells = shuf(range(12)).slice(0, total);
  const items = shuf(gs).map((g, i) => {
    const c = cells[i];
    const tri = g === "triangle" || g === "rtriangle";
    return { g, x: 6 + (c % 4) * 78 + rand(0, 12), y: 4 + Math.floor(c / 4) * 64 + rand(0, 6), rot: tri ? pickOne([0, 0, 90, 180, 30, -30]) : rand(-12, 12), s: 52 };
  });
  const name = target === "rhombus" ? "rhombuses" : SHAPE_NAMES[target] + "s";
  const text = "How many " + name + " are in the picture?";
  return Qx("shape", text, text, n, closeChoices(n, 1, 12), "A " + SHAPE_NAMES[target] + " can be turned any way and still be a " + SHAPE_NAMES[target] + ".", "Touch each " + SHAPE_NAMES[target] + " one time as you count. Check the sides and corners of each shape.", { k: "scatter", items });
}

function sgCompose(lv: number): Q {
  const pool = lv < 27 ? ["sq2tri", "rect2sq", "rect3sq"] : lv < 31 ? ["sq2tri", "rect3sq", "hex2trap", "hex3rho", "hex6tri"] : ["hex2trap", "hex3rho", "hex6tri", "sq4tri", "tri4tri"];
  const base = pickOne(pool);
  const inf = COMPOSE_INFO[base];
  const pl = inf.piece === "rhombus" ? "rhombuses" : inf.piece + "s";
  const text = "How many " + pl + " make this " + inf.whole + "?";
  return Qx("shape", text, text, inf.n, closeChoices(inf.n, 1, 8), "The dashed lines show where the pieces fit together.", "Touch each piece between the dashed lines one time as you count.", { k: "compose", base });
}

const COMPOSE_WHICH: Array<{ t: string; a: string; wrong: string[]; gs: string[] }> = [
  { t: "2 squares", a: "rectangle", wrong: ["triangle", "hexagon", "circle", "pentagon"], gs: ["square", "square"] },
  { t: "2 trapezoids", a: "hexagon", wrong: ["square", "triangle", "circle", "rectangle"], gs: ["trapezoid", "trapezoid"] },
  { t: "3 rhombuses", a: "hexagon", wrong: ["square", "circle", "triangle", "pentagon"], gs: ["rhombus", "rhombus", "rhombus"] },
  { t: "6 triangles", a: "hexagon", wrong: ["square", "circle", "pentagon", "rectangle"], gs: ["triangle", "triangle", "triangle", "triangle", "triangle", "triangle"] },
];

function sgComposeWhich(lv: number): Q {
  const c = pickOne(COMPOSE_WHICH);
  const text = "Put these " + c.t + " together. Which shape can they make?";
  return Qx("shape", text, text, gch(c.a), withOthers(gch(c.a), c.wrong.map((g) => gch(g)), 4), "Picture the pieces sliding together with no gaps.", "Count the outside sides of the new shape you would make.", { k: "row", gs: c.gs });
}

function sgQuadCount(lv: number): Q {
  const quads = ["square", "rectangle", "rhombus", "trapezoid", "parallelogram"];
  const non = ["triangle", "pentagon", "hexagon", "circle", "octagon"];
  const k = rand(1, 4);
  const gs = shuf(sampleN(quads, k).concat(sampleN(non, 5 - k)));
  const text = "How many of these shapes have exactly 4 sides?";
  return Qx("shape", text, text, k, closeChoices(k, 0, 5), "Count the sides on each shape, one shape at a time.", "A shape with 4 sides has 4 corners too. Check every shape.", { k: "row", gs });
}

function sgRows(lv: number): Q {
  const r = rand(2, lv < 35 ? 3 : 5);
  const c = rand(2, lv < 35 ? 5 : 6);
  const cells = range(r).map(() => "1".repeat(c));
  const text = "How many small squares make this rectangle?";
  return Qx("shape", text, text, r * c, closeChoices(r * c, 1, 40), "Count the squares in one row. Then count how many rows there are.", "Count row by row. Each row is shown with a dashed loop.", { k: "grid", cells, show: "rows" });
}

const SYM_G = ["square", "rectangle", "heart", "circle", "triangle", "hexagon", "star"];

function sgSym(lv: number): Q {
  const gs = sampleN(SYM_G, 3);
  const target = "@sym:" + gs[0] + ":1#t";
  const ch = [target, "@sym:" + gs[1] + ":0#a", "@sym:" + gs[2] + ":0#b"];
  const text = "Which fold line makes two matching halves?";
  return Qx("shape", text, "If you fold each shape on its dashed line, which one makes two matching halves?", target, shuf(ch), "Matching halves are the same size and shape, like a mirror.", "Picture folding on the dashed line. Would both sides land exactly on top of each other?", null);
}

function sgFaces(lv: number): Q {
  const r = rand(1, lv >= 38 ? 3 : lv >= 33 ? 2 : 1);
  if (r === 1) {
    const g = pickOne(["cube", "cylinder", "cone"]);
    const a = g === "cube" ? "square" : "circle";
    const text = "What shape is a flat face of a " + g + "?";
    return Qx("shape", text, text, gch(a), shuf(["circle", "square", "triangle", "rectangle"].map((x) => gch(x))), "A flat face is a flat side. Imagine tracing around it on paper.", "If you stamped the flat side in paint, what shape would it print?", { k: "shape", g, mark: "none" });
  }
  const edges = r === 3;
  const ans = edges ? 12 : 8;
  const text = edges ? "How many edges does a cube have?" : "How many corners does a cube have?";
  return Qx("shape", text, text, ans, closeChoices(ans, 4, 16), edges ? "An edge is a line where two flat faces meet." : "A corner is a point where edges meet.", edges ? "Count 4 edges on top, 4 on the bottom, and the ones going up and down." : "Count the corners on top, then the corners on the bottom.", { k: "shape", g: "cube", mark: "none" });
}

function sgShadeName(lv: number, dens: number[], multi: boolean, notation: boolean): Q {
  const n = pickOne(dens);
  const k = multi ? rand(1, n - 1) : 1;
  const shape = pickOne(n >= 6 ? ["rect", "circle"] : FSHAPES);
  const show = (kk: number, nn: number) => (notation ? kk + "/" + nn : fracWord(kk, nn));
  const ans = show(k, n);
  const others = fracCands(k, n, dens.concat(multi ? [] : [2, 3, 4])).map((c) => show(c.k, c.n));
  const text = notation ? "What fraction is shaded?" : "How much is shaded?";
  return Qx("shape", text, text, ans, withOthers(ans, others, 4), "Count all the equal parts. That tells the bottom number or the name, like fourths.", "Now count only the shaded, striped parts. That tells how many of those parts.", { k: "frac", shape, n, shade: k });
}

function sgSquareCorners(lv: number): Q {
  const SC: { [g: string]: number } = { square: 4, rectangle: 4, rtriangle: 1, rtrap: 2, house: 2, triangle: 0, rhombus: 0, hexagon: 0, parallelogram: 0 };
  if (rand(0, 2) === 0) {
    const text = "Which shape has 4 square corners?";
    const a = pickOne(["square", "rectangle"]);
    return Qx("shape", text, text, gch(a), withOthers(gch(a), ["rhombus", "parallelogram", "trapezoid", "hexagon"].map((g) => gch(g)), 4), "A square corner looks like the corner of a page.", "Check each corner. Tilted, slanted corners are not square corners.", null);
  }
  const g = pickOne(Object.keys(SC));
  const text = "How many square corners does this shape have?";
  return Qx("shape", text, text, SC[g], closeChoices(SC[g], 0, 5), "A square corner looks like the corner of a page.", "Hold the little square corner next to each corner of the shape. Does it fit exactly?", { k: "corner", g });
}

function sgUnitCompare(lv: number, notation: boolean): Q {
  const pair = sampleN(lv < 43 ? [2, 3, 4] : [2, 3, 4, 6, 8], 2);
  const big = Math.min(pair[0], pair[1]);
  const show = (n: number) => (notation ? "1/" + n : "one " + DEN1[n]);
  const shape = pickOne(["circle", "bar"]);
  const text = "Which is bigger: " + show(pair[0]) + " or " + show(pair[1]) + " of the same " + (shape === "circle" ? "pizza" : "sandwich") + "?";
  return Qx("shape", text, text, show(big), shuf([show(pair[0]), show(pair[1])]), "Look at the pictures. Both wholes are the same size.", "When a whole is cut into MORE parts, each part is smaller.", { k: "fracs", items: pair.map((n) => ({ shape, n, shade: 1, label: show(n) })) });
}

function sgCompareSame(lv: number): Q {
  const n = pickOne([3, 4, 6, 8]);
  const ks = sampleN(range(n - 1).map((i) => i + 1), 2);
  const lab = (k: number) => k + "/" + n;
  const text = "Which is more: " + lab(ks[0]) + " or " + lab(ks[1]) + "?";
  return Qx("shape", text, text, lab(Math.max(ks[0], ks[1])), shuf([lab(ks[0]), lab(ks[1])]), "The bars are the same size and cut into the same number of parts.", "Count the shaded, striped parts in each bar. More shaded parts means more.", { k: "fracs", items: ks.map((k) => ({ shape: "bar", n, shade: k, label: lab(k) })) });
}

function sgWholes(lv: number): Q {
  const n = pickOne([2, 3, 4, 6, 8]);
  const text = "How many " + DENS[n] + " make one whole?";
  return Qx("shape", text, text, n, closeChoices(n, 1, 10), "The picture is one whole cut into " + DENS[n] + ".", "Count every equal part in the whole.", { k: "frac", shape: pickOne(["rect", "circle"]), n, shade: 0 });
}

const EQUIVS: number[][] = [[1, 2, 2, 4], [1, 2, 4, 8], [1, 3, 2, 6], [1, 2, 3, 6], [1, 4, 2, 8], [2, 3, 4, 6], [3, 4, 6, 8]];

function sgEquiv(lv: number): Q {
  const e = pickOne(EQUIVS);
  const text = e[0] + "/" + e[1] + " is the same as how many " + DENS[e[3]] + "?";
  return Qx("shape", text, text, e[2], closeChoices(e[2], 1, e[3]), "The two bars are the same size. Look at where the shading stops on the top bar.", "Count the parts of the bottom bar that fit under the shaded part of the top bar.", { k: "fracs", items: [{ shape: "bar", n: e[1], shade: e[0], label: e[0] + "/" + e[1] }, { shape: "bar", n: e[3], shade: 0, label: DENS[e[3]] }] });
}

function sgSetFrac(lv: number): Q {
  const n = rand(3, 6);
  const k = rand(1, n - 1);
  const pair = sampleN(["heart", "circle", "star", "moon", "square"], 2);
  const gs = shuf(range(n).map((i) => (i < k ? pair[0] : pair[1])));
  const ans = k + "/" + n;
  const others = [n - k + "/" + n, k + "/" + (n + 1), "1/" + n, k + 1 + "/" + n, k + "/" + (n - k)].filter((s) => {
    const p = s.split("/");
    return parseInt(p[1], 10) > 0 && parseInt(p[0], 10) * n !== k * parseInt(p[1], 10);
  });
  const nm = SHAPE_PLURAL[pair[0]] || pair[0] + "s";
  const text = "What fraction of the shapes are " + nm + "?";
  return Qx("shape", text, text, ans, withOthers(ans, others, 4), "Count all the shapes. That is the bottom number.", "Count only the " + nm + ". That is the top number.", { k: "row", gs });
}

function sgCompareDiff(lv: number): Q {
  const k = pickOne([1, 2, 3]);
  const opts = [[3, 6], [2, 4], [4, 8], [3, 4], [4, 6], [6, 8]].filter((p) => p[0] > k);
  const p = pickOne(opts);
  const lab = (n: number) => k + "/" + n;
  const text = "Which is more: " + lab(p[0]) + " or " + lab(p[1]) + "?";
  const items = shuf(p).map((n) => ({ shape: "bar", n, shade: k, label: lab(n) }));
  return Qx("shape", text, text, lab(p[0]), shuf([lab(p[0]), lab(p[1])]), "Both bars are the same size. Compare how far the shading goes.", "Same number of parts shaded, but bigger parts make more. Fewer cuts means bigger parts.", { k: "fracs", items });
}

function sgSign(lv: number): Q {
  const cands: number[][] = [[1, 2, 2, 4], [2, 3, 4, 6], [1, 4, 2, 8], [1, 3, 1, 6], [3, 4, 2, 4], [1, 2, 3, 4], [2, 6, 1, 3], [5, 6, 2, 3], [3, 8, 1, 2], [1, 2, 4, 8]];
  const c = pickOne(cands);
  const flip = rand(0, 1) === 1;
  const a = flip ? [c[2], c[3]] : [c[0], c[1]];
  const b = flip ? [c[0], c[1]] : [c[2], c[3]];
  const va = a[0] / a[1];
  const vb = b[0] / b[1];
  const ans = Math.abs(va - vb) < 1e-9 ? "=" : va < vb ? "<" : ">";
  const text = a[0] + "/" + a[1] + " ☐ " + b[0] + "/" + b[1] + ". Which sign goes in the box?";
  return Qx("shape", text, a[0] + " over " + a[1] + ", box, " + b[0] + " over " + b[1] + ". Which sign goes in the box: less than, equal to, or greater than?", ans, ["<", "=", ">"], "The bars are the same size. Compare how far the shading goes on each one.", "If the shading stops at the same place, use =. The open side of < or > faces the bigger amount.", { k: "fracs", items: [{ shape: "bar", n: a[1], shade: a[0], label: a[0] + "/" + a[1] }, { shape: "bar", n: b[1], shade: b[0], label: b[0] + "/" + b[1] }] });
}

function sgOctagon(lv: number): Q {
  if (rand(0, 1) === 0) return sgName(4, ["pentagon", "hexagon", "octagon", "rectangle", "trapezoid"], false);
  const g = pickOne(["pentagon", "hexagon", "octagon"]);
  const ans = g === "pentagon" ? 5 : g === "hexagon" ? 6 : 8;
  const text = "How many sides does this " + g + " have?";
  return Qx("shape", text, text, ans, closeChoices(ans, 3, 10), "Count each straight side once.", "Start at the top and go all the way around. The picture now has a dot on each side.", { k: "shape", g, mark: "sides" });
}

function sgQuadClass(lv: number): Q {
  if (rand(0, 1) === 0) return sgRiddle(Math.max(lv, 46));
  const non = pickOne(["pentagon", "triangle", "hexagon", "octagon"]);
  const text = "A quadrilateral has 4 sides. Which shape is NOT a quadrilateral?";
  const quads = sampleN(["square", "rectangle", "rhombus", "trapezoid", "parallelogram"], 3);
  return Qx("shape", text, text, gch(non), shuf([gch(non)].concat(quads.map((g) => gch(g)))), "Count the sides of each shape.", "Three shapes have exactly 4 sides. Find the one that does not.", null);
}

const SHAPE_SKILLS: Skill[] = [
  { id: "tap", at: 1, gen: (lv) => sgTap(lv < 3 ? 1 : 2, flatFor(lv), false) },
  { id: "odd", at: 2, gen: (lv) => sgOdd(oddLv(lv)) },
  { id: "name", at: 3, gen: (lv) => sgName(lv < 5 ? 2 : 4, flatFor(lv), false) },
  { id: "patAB", at: 4, gen: (lv) => sgPattern("AB", lv >= 12) },
  { id: "sides", at: 5, gen: (lv) => sgSides(lv < 13 ? 3 : 4, "sides") },
  { id: "corners", at: 6, gen: (lv) => sgSides(lv < 13 ? 3 : 4, "corners") },
  { id: "patAAB", at: 7, gen: (lv) => sgPattern(pickOne(["AAB", "ABB"]), lv >= 14) },
  { id: "solidtap", at: 8, gen: (lv) => sgTap(2, SOLIDS, lv >= 12 && rand(0, 1) === 0) },
  { id: "position", at: 9, gen: (lv) => sgPos(lv < 14 ? 5 : 6) },
  { id: "find", at: 10, gen: () => sgFind(rand(0, 1) === 0 ? "sides" : "corners") },
  { id: "patABC", at: 11, gen: (lv) => sgPattern(pickOne(["ABC", "AABB"]), lv >= 16) },
  { id: "solidname", at: 12, gen: () => sgSolid(6) },
  { id: "newshapes", at: 13, gen: () => (rand(0, 1) === 0 ? sgName(4, ["trapezoid", "rhombus", "pentagon", "hexagon", "rectangle", "square"], false) : sgTap(2, ["trapezoid", "rhombus", "pentagon", "hexagon", "square"], false)) },
  { id: "grow", at: 14, gen: (lv) => sgGrow(lv < 20 ? 4 : 6) },
  { id: "equal", at: 15, gen: sgEqual },
  { id: "parts", at: 16, gen: sgParts },
  { id: "solidattr", at: 17, gen: sgSolidAttr },
  { id: "numnext", at: 18, gen: (lv) => sgNums(lv, "next") },
  { id: "fourths", at: 19, gen: (lv) => sgWhichShows(lv, pickOne([2, 4])) },
  { id: "riddle", at: 20, gen: sgRiddle },
  { id: "nummid", at: 21, gen: (lv) => sgNums(lv, "mid") },
  { id: "count", at: 22, gen: sgCount },
  { id: "compose", at: 23, gen: sgCompose },
  { id: "quadcount", at: 24, gen: sgQuadCount },
  { id: "composewhich", at: 25, gen: sgComposeWhich },
  { id: "rule", at: 26, gen: (lv) => sgNums(lv, "rule") },
  { id: "rows", at: 27, gen: sgRows },
  { id: "sym", at: 28, gen: sgSym },
  { id: "faces", at: 29, gen: sgFaces },
  { id: "halffourth", at: 30, gen: (lv) => sgShadeName(lv, [2, 4], false, false) },
  { id: "numbig", at: 31, gen: (lv) => sgNums(lv, rand(0, 1) === 0 ? "next" : "mid") },
  { id: "octagon", at: 32, gen: sgOctagon },
  { id: "cubeparts", at: 33, gen: (lv) => sgFaces(Math.max(lv, 38)) },
  { id: "fourthsname", at: 34, gen: (lv) => sgShadeName(lv, [4], true, false) },
  { id: "squarecorner", at: 35, gen: sgSquareCorners },
  { id: "thirds", at: 36, gen: (lv) => sgWhichShows(lv, 3) },
  { id: "thirdsname", at: 37, gen: (lv) => sgShadeName(lv, [3, 4], true, false) },
  { id: "unitcompare", at: 38, gen: (lv) => sgUnitCompare(lv, false) },
  { id: "sixths", at: 39, gen: (lv) => (rand(0, 1) === 0 ? sgWhichShows(lv, 6) : sgParts(Math.max(lv, 36))) },
  { id: "notation", at: 40, gen: (lv) => sgShadeName(lv, [2, 3, 4], lv >= 44, true) },
  { id: "comparesame", at: 41, gen: sgCompareSame },
  { id: "wholes", at: 42, gen: sgWholes },
  { id: "unitnotation", at: 43, gen: (lv) => sgUnitCompare(lv, true) },
  { id: "eighths", at: 44, gen: (lv) => sgShadeName(lv, [6, 8], true, true) },
  { id: "equiv", at: 45, gen: sgEquiv },
  { id: "setfrac", at: 46, gen: sgSetFrac },
  { id: "quadclass", at: 47, gen: sgQuadClass },
  { id: "comparediff", at: 48, gen: sgCompareDiff },
  { id: "rulebig", at: 49, gen: (lv) => sgNums(lv, pickOne(["next", "mid", "rule"])) },
  { id: "sign", at: 50, gen: sgSign },
];

/* ---------- Capy Measures skills ---------- */

const CV: { [c: string]: number } = { penny: 1, nickel: 5, dime: 10, quarter: 25, dollar: 100 };

function coinsFor(total: number, allowed: string[], maxN: number): string[] | null {
  for (let tries = 0; tries < 60; tries++) {
    const out: string[] = [];
    let left = total;
    while (left > 0 && out.length < maxN) {
      const fit = allowed.filter((c) => CV[c] <= left);
      if (fit.length === 0) break;
      const c = rand(0, 2) === 0 ? pickOne(fit) : fit.reduce((m, x) => (CV[x] > CV[m] ? x : m), fit[0]);
      out.push(c);
      left -= CV[c];
    }
    if (left === 0 && out.length >= 2) return out;
  }
  return null;
}

function sortCoins(cs: string[]): string[] {
  return cs.slice().sort((a, b) => CV[b] - CV[a]);
}

function msCoinSum(lv: number, allowed: string[], lo: number, hi: number, maxN: number): Q {
  let cs: string[] | null = null;
  let total = 0;
  while (!cs) {
    total = rand(lo, hi);
    cs = coinsFor(total, allowed, maxN);
  }
  const shown = lv >= 27 ? shuf(cs) : sortCoins(cs);
  const steps = allowed.indexOf("quarter") >= 0 ? [1, 5, 10, 25] : [1, 5, 10];
  const text = total >= 100 ? "How much money is there?" : "How many cents in all?";
  return Qx(
    "measure",
    text,
    text,
    cents(total),
    centsChoices(total, steps),
    "Start with the coin worth the most, then count on.",
    "Count on: dimes by tens, nickels by fives, pennies by ones" + (allowed.indexOf("quarter") >= 0 ? ", and a quarter is 25" : "") + (allowed.indexOf("dollar") >= 0 ? ". A dollar is 100 cents" : "") + ".",
    { k: "coins", coins: shown.map((c) => ({ name: c, value: lv < 33 })) },
  );
}

function msCoinValue(lv: number, names: string[]): Q {
  const c = pickOne(names);
  if (rand(0, 1) === 0) {
    const text = "How many cents is a " + c + " worth?";
    return Qx("measure", text, text, CV[c], shuf([1, 5, 10, 25]), "Coins are worth different amounts. A small coin can be worth more than a bigger one!", "Say the coins in order from least to most: penny, nickel, dime" + (names.indexOf("quarter") >= 0 ? ", quarter." : "."), { k: "coins", coins: [{ name: c, value: false }] });
  }
  const text = "Which coin is worth " + CV[c] + (CV[c] === 1 ? " cent?" : " cents?");
  return Qx("measure", text, text, "@coin:" + c, shuf(names.map((x) => "@coin:" + x)), "Each coin has a name and a value. The coins show their names.", "Say the coins in order from least to most: penny, nickel, dime" + (names.indexOf("quarter") >= 0 ? ", quarter." : ".") + " Which one matches?", null);
}

function msCoinSets(lv: number): Q {
  const target = 5 * rand(4, 16);
  const allowed = ["quarter", "dime", "nickel"];
  const totals = [target, target + pickOne([5, 10]), target - pickOne([5, 10])];
  const sets: string[] = [];
  for (let i = 0; i < totals.length; i++) {
    let cs: string[] | null = null;
    let guard = 0;
    while (!cs && guard < 20) {
      guard += 1;
      cs = coinsFor(totals[i], allowed, 6);
    }
    if (!cs) return msCoinSum(lv, ["quarter", "dime", "nickel", "penny"], 40, 100, 7);
    sets.push("@coins:" + sortCoins(cs).join(".") + "#" + i);
  }
  const text = "Which coins make " + target + "¢?";
  return Qx("measure", text, "Which coins make " + target + " cents?", sets[0], shuf(sets), "Add up each group of coins.", "Count on from the biggest coin in each group, and stop when you reach " + target + ".", null);
}

const SHOP_G = ["star", "heart", "flower", "fish", "moon", "leaf"];

function msChange(lv: number, have: number, priceLo: number, priceHi: number): Q {
  const price = 5 * rand(Math.ceil(priceLo / 5), Math.floor(priceHi / 5)) + (lv >= 45 && rand(0, 1) === 0 ? rand(1, 4) : 0);
  const g = pickOne(SHOP_G);
  let haveCoins: string[] = [];
  if (have >= 100) for (let i = 0; i < have / 100; i++) haveCoins.push("dollar");
  else haveCoins = sortCoins(coinsFor(have, ["quarter", "dime"], 6) || ["quarter", "quarter"]);
  const real = haveCoins.reduce((s, c) => s + CV[c], 0);
  const p = Math.min(price, real - 5);
  const ans = real - p;
  const text = "You have " + cents(real) + ". You buy the " + g + " sticker for " + cents(p) + ". How much money is left?";
  return Qx("measure", text, text, cents(ans), centsChoices(ans, [5, 10, 1, 25]), "Count up from the price to the money you have.", "Start at " + cents(p) + " and count up by fives or tens until you reach " + cents(real) + ".", { k: "shop", tags: [{ g, price: cents(p) }], have: haveCoins });
}

function msMoney2(lv: number): Q {
  const have = pickOne([200, 300]);
  const p2 = 5 * rand(4, 12);
  const p1 = 5 * rand(15, Math.min(30, (have - p2) / 5 - 2));
  const gs = sampleN(SHOP_G, 2);
  const ans = have - p1 - p2;
  const text = "You have " + cents(have) + ". You buy the " + gs[0] + " for " + cents(p1) + " and the " + gs[1] + " for " + cents(p2) + ". How much is left?";
  return Qx("measure", text, text, cents(ans), centsChoices(ans, [5, 10, 25, 100]), "First add the two prices. Then take that away from what you have.", "Count up from the total price to " + cents(have) + ".", { k: "shop", tags: [{ g: gs[0], price: cents(p1) }, { g: gs[1], price: cents(p2) }], have: range(have / 100).map(() => "dollar") });
}

function clockArt(h: number, m: number, fine: boolean): Art {
  return { k: "clock", h, full: true, m, fine };
}

function msReadTime(lv: number, mins: number[], fine: boolean): Q {
  const h = rand(1, 12);
  const m = pickOne(mins);
  const ans = tm(h, m);
  const pool: string[] = [];
  const nh = (h % 12) + 1;
  pool.push(tm(nh, m), tm(h, (m + 5) % 60), tm(h, (m + 55) % 60));
  if (m % 5 === 0 && m > 0) pool.push(tm(m / 5, (h * 5) % 60));
  if (fine) pool.push(tm(h, (m + 1) % 60), tm(h, (m + 59) % 60), tm(h, (m + 10) % 60));
  if (m === 30) pool.push(tm(h, 0), tm(nh, 0));
  const text = "What time is it?";
  return Qx("measure", text, "What time does the clock show?", ans, withOthers(ans, pool.filter((p) => p !== ans), 4), "The short hand shows the hour. The long hand shows the minutes.", m === 30 ? "When the long hand points to 6, it is half past. The hour is the number the short hand just passed." : fine ? "Count by fives to the last number the long hand passed, then count on by ones for each little mark." : "Count by fives for each number the long hand has passed. The hour is the number the short hand just passed.", clockArt(h, m, fine));
}

function msPickTime(lv: number, mins: number[]): Q {
  const h = rand(1, 12);
  const m = pickOne(mins);
  const nh = (h % 12) + 1;
  const ids = [h + ":" + m, nh + ":" + m, h + ":" + ((m + 30) % 60)].map((s, i) => "@clock:" + s + "#" + i);
  const text = "Which clock shows " + tm(h, m) + "?";
  return Qx("measure", text, text, ids[0], shuf(ids), "First check the long hand for the minutes.", "Then check the short hand: it should be at or just past " + h + ".", null);
}

function msLater(lv: number): Q {
  const h = rand(1, 12);
  const m = lv >= 38 ? pickOne([0, 30]) : 0;
  const opts = lv >= 38 ? [60, 120, 180, 30, -60] : [60, 120, 180];
  const d = pickOne(opts);
  const t = addMin(h, m, d);
  const ans = tm(t[0], t[1]);
  const words = d === 30 ? "30 minutes" : d === -60 ? "1 hour" : d / 60 + (d === 60 ? " hour" : " hours");
  const text = d < 0 ? "What time was it 1 hour ago?" : "What time will it be in " + words + "?";
  const pool = [addMin(h, m, d + 60), addMin(h, m, d - 60), addMin(h, m, d + 30), addMin(h, m, -d), addMin(h, m, 0)].map((x) => tm(x[0], x[1]));
  return Qx("measure", text, text, ans, withOthers(ans, pool.filter((p) => p !== ans), 4), "First read the time on the clock.", d === 30 ? "30 minutes is half an hour: the long hand goes halfway around." : "Move the short hand " + (d < 0 ? "back" : "forward") + " one number for each hour.", clockArt(h, m, false));
}

function msElapsed(lv: number, kind: "hr" | "min" | "cross"): Q {
  if (kind === "hr") {
    const h = rand(1, 10);
    const k = rand(1, 5);
    const e = addMin(h, 0, k * 60);
    const ans = k + (k === 1 ? " hour" : " hours");
    const text = "How long is it from the start time to the end time?";
    return Qx("measure", text, text, ans, withOthers(ans, [1, 2, 3, 4, 5, 6].filter((x) => x !== k).map((x) => x + (x === 1 ? " hour" : " hours")), 4), "Read both clocks first.", "Count the hours from start to end. The hops show one hour each.", { k: "clocks", a: [h, 0], b: e, hops: k, hopLabel: "1 hour" });
  }
  if (kind === "min" || rand(0, 1) === 0) {
    const h = rand(1, 12);
    const span = 5 * rand(kind === "min" ? 2 : 4, kind === "min" ? 9 : 11);
    const start = kind === "min" ? 5 * rand(0, (60 - span) / 5) : 5 * rand(Math.max(0, (60 - span) / 5 + 1), 11);
    const e = addMin(h, start, span);
    const ans = span + " minutes";
    const text = "How many minutes from the start time to the end time?";
    return Qx("measure", text, text, ans, withOthers(ans, [span - 5, span + 5, span - 10, span + 10, 60 - span].filter((x) => x > 0 && x !== span).map((x) => x + " minutes"), 4), "Read both clocks first.", "Count by fives as the long hand moves from start to end. Each hop is 5 minutes.", { k: "clocks", a: [h, start], b: e, hops: span / 5, hopLabel: "5 min" });
  }
  const h = rand(1, 12);
  const m = 5 * rand(6, 11);
  const span = 5 * rand(3, 9);
  const e = addMin(h, m, span);
  const ans = tm(e[0], e[1]);
  const text = "The show starts at " + tm(h, m) + " and lasts " + span + " minutes. What time does it end?";
  const pool = [addMin(h, m, span + 5), addMin(h, m, span - 5), [h, (m + span) % 60], addMin(h, m, span + 60)].map((x) => tm(x[0], x[1]));
  return Qx("measure", text, text, ans, withOthers(ans, pool.filter((p) => p !== ans), 4), "Count on by fives from the start time.", "When the minutes pass 60, the hour goes up by one and the minutes start again from 0.", clockArt(h, m, false));
}

const BAR_G = ["star", "heart", "moon", "flower", "fish", "leaf"];

function distinctCounts(n: number, lo: number, hi: number, step: number): number[] {
  const pool = range(Math.floor((hi - lo) / step) + 1).map((i) => lo + i * step);
  return sampleN(pool, n);
}

function nameOfG(g: string): string {
  return SHAPE_PLURAL[g] || SHAPE_NAMES[g] + "s";
}

function msBar(lv: number, kind: "read" | "more" | "two", step: number): Q {
  const n = kind === "two" ? rand(3, 4) : rand(3, 4);
  const top = step === 1 ? 10 : step === 2 ? 20 : 40;
  const counts = distinctCounts(n, step, top, step);
  const rows = sampleN(BAR_G, n).map((g, i) => ({ g, n: counts[i] }));
  const art: Art = { k: "bar", rows, step, top };
  const read = "Find the top of the bar, then look across to the numbers on the side.";
  if (kind === "read") {
    if (rand(0, 2) === 0) {
      const most = rand(0, 1) === 0;
      const best = rows.slice().sort((x, y) => (most ? y.n - x.n : x.n - y.n))[0];
      const text = "Which one has the " + (most ? "most" : "fewest") + "?";
      return Qx("measure", text, text, gch(best.g), shuf(rows.map((r) => gch(r.g))), "Compare how tall the bars are.", most ? "The tallest bar has the most." : "The shortest bar has the fewest.", art);
    }
    const r = pickOne(rows);
    const text = "How many " + nameOfG(r.g) + "?";
    return Qx("measure", text, text, r.n, nearBy(r.n, [step, 2 * step, 1], 0, top + step), read, step > 1 ? "The numbers on the side go up by " + step + ". A bar that stops between two lines is halfway between them." : "Put your finger on the top of the bar and slide it straight across to the numbers.", art);
  }
  const two = sampleN(rows, kind === "two" ? 3 : 2);
  if (kind === "more" || two.length < 3) {
    const big = two[0].n > two[1].n ? two[0] : two[1];
    const small = big === two[0] ? two[1] : two[0];
    if (rand(0, 2) === 0) {
      const ans = big.n + small.n;
      const text = "How many " + nameOfG(big.g) + " and " + nameOfG(small.g) + " in all?";
      return Qx("measure", text, text, ans, nearBy(ans, [step, 2 * step, 10], 0, 100), read, "Find each number, then add them.", art);
    }
    const ans = big.n - small.n;
    const text = "How many more " + nameOfG(big.g) + " than " + nameOfG(small.g) + "?";
    return Qx("measure", text, text, ans, nearBy(ans, [step, 2 * step, 1], 0, 60), read, "Find each number. Then take the smaller one away from the bigger one.", art);
  }
  const sorted = two.slice().sort((x, y) => x.n - y.n);
  const a = sorted[0];
  const b = sorted[1];
  const c = sorted[2];
  if (a.n + b.n > c.n) {
    const ans = a.n + b.n - c.n;
    const text = "How many more " + nameOfG(a.g) + " and " + nameOfG(b.g) + " together than " + nameOfG(c.g) + "?";
    return Qx("measure", text, text, ans, nearBy(ans, [1, 2, step + 1], 0, 60), "Step 1: add the first two. Step 2: compare with the third.", "Add " + nameOfG(a.g) + " and " + nameOfG(b.g) + " first. Then take away the " + nameOfG(c.g) + ".", art);
  }
  const ans = a.n + b.n + c.n;
  const text = "How many " + nameOfG(a.g) + ", " + nameOfG(b.g) + ", and " + nameOfG(c.g) + " in all?";
  return Qx("measure", text, text, ans, nearBy(ans, [1, 2, 10], 0, 120), read, "Find all three numbers, then add them.", art);
}

function msPicto(lv: number, key: number): Q {
  const n = rand(3, 4);
  const per = distinctCounts(n, 1, key === 2 ? 8 : 6, 1);
  const rows = sampleN(BAR_G, n).map((g, i) => ({ g, n: per[i] * key }));
  const art: Art = { k: "picto", rows, key };
  if (lv >= 42 && rand(0, 1) === 0) {
    const two = sampleN(rows, 2);
    const big = two[0].n > two[1].n ? two[0] : two[1];
    const small = big === two[0] ? two[1] : two[0];
    const ans = big.n - small.n;
    const text = "How many more votes for " + nameOfG(big.g) + " than " + nameOfG(small.g) + "?";
    return Qx("measure", text, text, ans, nearBy(ans, [key, 1, 2 * key], 1, 60), "Look at the key. Each smile counts as " + key + " votes.", "Count by " + key + "s along each row. The numbers under the smiles help you.", art);
  }
  const r = pickOne(rows);
  const text = "Kids voted for their favorite picture. How many votes for " + nameOfG(r.g) + "?";
  return Qx("measure", text, text, r.n, nearBy(r.n, [key, 1, r.n / key], 1, 60), "Look at the key. Each smile counts as " + key + " votes, not 1.", "Count by " + key + "s, one smile at a time. The numbers under the smiles help you.", art);
}

function msLinePlot(lv: number, hard: boolean): Q {
  const lo = rand(2, 4);
  const hi = lo + 5;
  let counts: number[] = [];
  do {
    counts = range(6).map(() => rand(0, 4));
  } while (counts.filter((c) => c === Math.max.apply(null, counts)).length > 1 || counts.reduce((s, c) => s + c, 0) < 6);
  const art: Art = { k: "lineplot", lo, hi, counts, label: "length of each pencil (inches)" };
  const intro = "The line plot shows how long some pencils are. ";
  if (!hard) {
    if (rand(0, 1) === 0) {
      const i = rand(0, 5);
      const text = "How many pencils are " + (lo + i) + " inches long?";
      return Qx("measure", text, intro + text, counts[i], closeChoices(counts[i], 0, 6), "Find " + (lo + i) + " on the number line.", "Count the ✕ marks stacked above " + (lo + i) + ". Each ✕ is one pencil.", art);
    }
    const mx = counts.indexOf(Math.max.apply(null, counts));
    const ans = lo + mx + " inches";
    const text = "Which length has the most pencils?";
    return Qx("measure", text, intro + text, ans, withOthers(ans, range(6).filter((i) => i !== mx).map((i) => lo + i + " inches"), 4), "Look for the tallest stack of ✕ marks.", "Find the tallest stack. Read the number under it.", art);
  }
  const r = rand(0, 2);
  if (r === 0) {
    const cut = lo + rand(1, 3);
    const ans = counts.reduce((s, c, i) => s + (lo + i > cut ? c : 0), 0);
    const text = "How many pencils are longer than " + cut + " inches?";
    return Qx("measure", text, intro + text, ans, closeChoices(ans, 0, 24), "Longer than " + cut + " means the numbers to the right of " + cut + ".", "Do not count the stack on " + cut + ". Add the ✕ marks on every number after it.", art);
  }
  if (r === 1) {
    const ans = counts.reduce((s, c) => s + c, 0);
    const text = "How many pencils are there in all?";
    return Qx("measure", text, intro + text, ans, closeChoices(ans, 1, 30), "Each ✕ is one pencil.", "Count the ✕ marks on every number and add them up.", art);
  }
  const ij = sampleN(range(6), 2);
  const big = counts[ij[0]] >= counts[ij[1]] ? ij[0] : ij[1];
  const small = big === ij[0] ? ij[1] : ij[0];
  const ans = counts[big] - counts[small];
  const text = "How many more pencils are " + (lo + big) + " inches long than " + (lo + small) + " inches long?";
  return Qx("measure", text, intro + text, ans, closeChoices(ans, 0, 6), "Count the ✕ marks above each number.", "Take the smaller stack away from the bigger stack.", art);
}

function msRuler(lv: number, unit: "in" | "cm", kind: "zero" | "diff" | "mid"): Q {
  const max = unit === "in" ? 8 : 15;
  const uw = unit === "in" ? "inches" : "centimeters";
  if (kind === "diff") {
    const ab = sampleN(range(max - 1).map((i) => i + 2), 2);
    const objs = sampleN(RULER_OBJ, 2);
    const longer = ab[0] > ab[1] ? 0 : 1;
    const ans = Math.abs(ab[0] - ab[1]);
    const text = "How many " + uw + " longer is the " + rulerName(objs[longer]) + " than the " + rulerName(objs[1 - longer]) + "?";
    return Qx("measure", text, text, ans, closeChoices(ans, 1, max), "Measure each one with the ruler first.", "Find both lengths, then take the smaller one away from the bigger one.", { k: "ruler", unit, max, objs: [{ o: objs[0], from: 0, to: ab[0] }, { o: objs[1], from: 0, to: ab[1] }] });
  }
  const o = pickOne(RULER_OBJ);
  const from = kind === "mid" ? rand(1, unit === "in" ? 3 : 5) : 0;
  const to = rand(from + 2, max);
  const ans = to - from;
  const text = "How many " + uw + " long is the " + rulerName(o) + "?";
  const pool = closeChoices(ans, 1, max) as number[];
  const choices = kind === "mid" && pool.indexOf(to) < 0 && to <= max ? withOthers(ans, pool.filter((x) => x !== ans).slice(0, 2).concat([to]), 4) : pool;
  return Qx("measure", text, text, ans, choices, kind === "mid" ? "The " + rulerName(o) + " does not start at 0!" : "Line up the end of the " + rulerName(o) + " with 0 on the ruler.", kind === "mid" ? "Count the spaces on the ruler from where it starts to where it ends. The dashed lines help." : "Read the number where the " + rulerName(o) + " ends. The dashed lines help.", { k: "ruler", unit, max, objs: [{ o, from, to }] });
}

const ESTIMATES: Array<{ t: string; a: string; w: string[] }> = [
  { t: "About how long is a crayon?", a: "3 inches", w: ["3 feet", "3 yards"] },
  { t: "About how long is a new pencil?", a: "7 inches", w: ["7 feet", "7 yards"] },
  { t: "About how tall is a door?", a: "7 feet", w: ["7 inches", "7 centimeters"] },
  { t: "About how long is a paper clip?", a: "3 centimeters", w: ["3 meters", "3 feet"] },
  { t: "About how long is a school bus?", a: "12 meters", w: ["12 centimeters", "12 inches"] },
  { t: "Which tool would you use to measure how long a book is?", a: "ruler", w: ["clock", "scale", "cup"] },
  { t: "Which tool tells you how heavy an apple is?", a: "scale", w: ["ruler", "clock", "cup"] },
  { t: "Which tool tells you how long until lunch?", a: "clock", w: ["ruler", "scale", "cup"] },
];

function msEstimate(lv: number): Q {
  const e = pickOne(ESTIMATES);
  return Qx("measure", e.t, e.t, e.a, withOthers(e.a, e.w, 4), "Think about how big the real thing is.", "An inch is about the width of a thumb. A foot is about as long as a big book. A meter is about one big step.", null);
}

function rectCells(w: number, h: number): string[] {
  return range(h).map(() => "1".repeat(w));
}

function msPerim(lv: number, shape: "rect" | "L"): Q {
  let cells: string[];
  if (shape === "rect") cells = rectCells(rand(2, lv < 40 ? 4 : 6), rand(1, lv < 40 ? 3 : 4));
  else cells = lShape(lv);
  let ans = 0;
  const rows = cells.length;
  const on = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < cells[r].length && cells[r][c] === "1";
  for (let r = 0; r < rows; r++) for (let c = 0; c < cells[r].length; c++) if (on(r, c)) ans += (on(r - 1, c) ? 0 : 1) + (on(r + 1, c) ? 0 : 1) + (on(r, c - 1) ? 0 : 1) + (on(r, c + 1) ? 0 : 1);
  const text = "Each square side is 1 unit. What is the perimeter (the distance all the way around)?";
  return Qx("measure", text, text, ans, closeChoices(ans, 4, 40), "Perimeter means the outside edge only. Do not count lines inside the shape.", "Walk around the outside edge and count each unit side. The dots show each side to count.", { k: "grid", cells, show: "perim" });
}

function lShape(lv: number): string[] {
  const w = rand(3, 5);
  const h = rand(3, 4);
  const cw = rand(1, w - 2);
  const ch = rand(1, h - 2);
  return range(h).map((r) => range(w).map((c) => (r < ch && c >= w - cw ? "0" : "1")).join(""));
}

function msArea(lv: number, kind: "rect" | "big" | "L"): Q {
  const cells = kind === "L" ? lShape(lv) : kind === "big" ? rectCells(rand(3, 8), rand(3, 6)) : rectCells(rand(2, 5), rand(2, 4));
  const ans = cells.join("").split("").filter((x) => x === "1").length;
  const text = "Each square is 1 square unit. What is the area (how many squares cover the shape)?";
  return Qx("measure", text, text, ans, closeChoices(ans, 2, 50), kind === "big" ? "Count the squares in one row, then count on by that number for each row." : "Count every square inside the shape once.", kind === "big" ? "The dots mark every square. Count one row, then add a row at a time." : "Touch each dot as you count. Each dot is one square.", { k: "grid", cells, show: kind === "big" ? "rows" : "area" });
}

function msPerimLab(lv: number): Q {
  const w = rand(3, 10);
  let h = rand(2, 8);
  if (h === w) h = h > 2 ? h - 1 : h + 1;
  const unit = pickOne(["cm", "in", "m"]);
  const all = lv < 48;
  const ans = 2 * (w + h);
  const text = "What is the perimeter of this rectangle?";
  return Qx("measure", text, text, ans + " " + unit, withOthers(ans + " " + unit, [w + h, ans + 2, ans - 2, w * h, ans + 1].filter((x) => x !== ans).map((x) => x + " " + unit), 4), "Perimeter is the distance all the way around: add all 4 sides.", all ? "Add the top, the right side, the bottom, and the left side." : "A rectangle's opposite sides are the same length. The bottom matches the top, and the right side matches the left.", { k: "rectlab", w, h, unit, labelAll: all });
}

const MEASURE_SKILLS: Skill[] = [
  { id: "length", at: 1, gen: (lv) => mLen(lv < 4 ? 1 : 2) },
  { id: "length3", at: 2, gen: () => mLen(2) },
  { id: "more", at: 3, gen: (lv) => mMore(lv < 6 ? 1 : 3) },
  { id: "balance", at: 4, gen: () => mBalance(2) },
  { id: "units", at: 5, gen: (lv) => mUnits(lv < 9 ? 2 : 3) },
  { id: "graph", at: 6, gen: () => mGraph(3, false) },
  { id: "balanceobj", at: 7, gen: () => mBalance(3) },
  { id: "tally", at: 8, gen: () => mGraph(3, true) },
  { id: "clockhr", at: 9, gen: () => mClock(5) },
  { id: "coinval", at: 10, gen: (lv) => msCoinValue(lv, ["penny", "nickel", "dime"]) },
  { id: "unitdiff", at: 11, gen: (lv) => mUnitDiff(lv < 16 ? 4 : 6) },
  { id: "graphmore", at: 12, gen: () => mGraph(5, false) },
  { id: "clockpick", at: 13, gen: (lv) => msPickTime(lv, [0]) },
  { id: "coinsum1", at: 14, gen: (lv) => msCoinSum(lv, ["nickel", "penny"], 6, 25, 6) },
  { id: "tallymore", at: 15, gen: () => mGraph(6, true) },
  { id: "halfread", at: 16, gen: (lv) => (lv >= 20 && rand(0, 1) === 0 ? msPickTime(lv, [30, 0]) : msReadTime(lv, [30, 30, 0], false)) },
  { id: "coinsum2", at: 17, gen: (lv) => msCoinSum(lv, ["dime", "nickel", "penny"], 11, 50, 6) },
  { id: "bar", at: 18, gen: (lv) => msBar(lv, "read", 1) },
  { id: "think", at: 19, gen: () => mBalance(4) },
  { id: "coinsum3", at: 20, gen: (lv) => msCoinSum(lv, ["dime", "nickel", "penny"], 30, 99, 8) },
  { id: "barmore", at: 21, gen: (lv) => msBar(lv, "more", 1) },
  { id: "inches", at: 22, gen: (lv) => msRuler(lv, "in", "zero") },
  { id: "quarter", at: 23, gen: (lv) => (rand(0, 1) === 0 ? msCoinValue(lv, ["penny", "nickel", "dime", "quarter"]) : msCoinSum(lv, ["quarter", "dime", "nickel", "penny"], 26, 100, 6)) },
  { id: "fivemin", at: 24, gen: (lv) => msReadTime(lv, [5, 10, 15, 20, 25, 35, 40, 45, 50, 55], false) },
  { id: "change", at: 25, gen: (lv) => msChange(lv, pickOne([50, 60, 75, 90]), 10, 45) },
  { id: "cm", at: 26, gen: (lv) => msRuler(lv, "cm", "zero") },
  { id: "bar2step", at: 27, gen: (lv) => msBar(lv, "two", 1) },
  { id: "fivepick", at: 28, gen: (lv) => msPickTime(lv, [5, 10, 15, 20, 25, 35, 40, 45, 50, 55]) },
  { id: "coinsets", at: 29, gen: msCoinSets },
  { id: "rulerdiff", at: 30, gen: (lv) => msRuler(lv, pickOne(["in", "cm"]) as "in" | "cm", "diff") },
  { id: "dollars", at: 31, gen: (lv) => msCoinSum(lv, ["dollar", "quarter", "dime", "nickel", "penny"], 105, 300, 8) },
  { id: "rulermid", at: 32, gen: (lv) => msRuler(lv, pickOne(["in", "cm"]) as "in" | "cm", "mid") },
  { id: "later", at: 33, gen: msLater },
  { id: "estimate", at: 34, gen: msEstimate },
  { id: "elapsedhr", at: 35, gen: (lv) => msElapsed(lv, "hr") },
  { id: "perimeter", at: 36, gen: (lv) => msPerim(lv, "rect") },
  { id: "area", at: 37, gen: (lv) => msArea(lv, "rect") },
  { id: "picto2", at: 38, gen: (lv) => msPicto(lv, 2) },
  { id: "lineplot", at: 39, gen: (lv) => msLinePlot(lv, false) },
  { id: "elapsedmin", at: 40, gen: (lv) => msElapsed(lv, "min") },
  { id: "change1", at: 41, gen: (lv) => msChange(lv, 100, 15, 90) },
  { id: "minute", at: 42, gen: (lv) => msReadTime(lv, range(60).filter((m) => m % 5 !== 0), true) },
  { id: "arearows", at: 43, gen: (lv) => msArea(lv, "big") },
  { id: "perimlab", at: 44, gen: msPerimLab },
  { id: "scale5", at: 45, gen: (lv) => (rand(0, 1) === 0 ? msPicto(lv, 5) : msBar(lv, "read", 2)) },
  { id: "elapsedcross", at: 46, gen: (lv) => msElapsed(lv, "cross") },
  { id: "lineplot2", at: 47, gen: (lv) => msLinePlot(lv, true) },
  { id: "areaL", at: 48, gen: (lv) => msArea(lv, "L") },
  { id: "perimL", at: 49, gen: (lv) => msPerim(lv, "L") },
  { id: "money2", at: 50, gen: (lv) => (rand(0, 1) === 0 ? msMoney2(lv) : msBar(lv, "two", 2)) },
];

/* Pick a question for a level: mostly the newest 5 skills (newest weighted most), about 1 in 4 review. */
function runSkills(prefix: string, skills: Skill[], level: number): Q {
  const lv = Math.max(1, Math.min(NEW_MAX, Math.floor(level)));
  const avail = skills.filter((s) => s.at <= lv);
  const fresh = avail.filter((s) => s.at > lv - 5);
  const older = avail.filter((s) => s.at <= lv - 5);
  let s: Skill;
  let glv = lv;
  if (older.length > 0 && (fresh.length === 0 || rand(1, 100) <= 25)) {
    const recent = older.filter((x) => x.at > lv - 20);
    s = pickOne(recent.length > 0 && rand(1, 100) <= 75 ? recent : older);
    glv = Math.max(s.at, lv - rand(2, 8));
  } else {
    let total = 0;
    for (let i = 0; i < fresh.length; i++) total += 1 + (fresh[i].at - (lv - 5));
    let r = rand(1, total);
    s = fresh[fresh.length - 1];
    for (let i = 0; i < fresh.length; i++) {
      r -= 1 + (fresh[i].at - (lv - 5));
      if (r <= 0) {
        s = fresh[i];
        break;
      }
    }
  }
  const q = s.gen(glv);
  q.tag = prefix + s.id;
  return q;
}

function makeShape(level: number): Q {
  return runSkills("sg:", SHAPE_SKILLS, level);
}

function makeMeasure(level: number): Q {
  return runSkills("ms:", MEASURE_SKILLS, level);
}

function makeQ(mode: Mode, level: number, streak: number): Q {
  const lv = clampLevelFor(mode, level);
  if (mode === "add") return makeAdd(lv, streak);
  if (mode === "sub") return makeSub(lv);
  if (mode === "missing") return makeMissing(lv);
  if (mode === "place") return makePlace(lv);
  if (mode === "compare") return makeCompare(lv);
  if (mode === "skip") return makeSkip(lv);
  if (mode === "shape") return makeShape(lv);
  if (mode === "measure") return makeMeasure(lv);
  return makeStory(lv);
}

function HatMark(props: { hat: string }) {
  const hat = props.hat;
  if (hat === "none") return null;
  if (hat === "flower") {
    return (
      <g>
        <circle cx="58" cy="8" r="5" fill="#F59E0B" />
        <circle cx="58" cy="8" r="2" fill="#FDE68A" />
      </g>
    );
  }
  if (hat === "party") {
    return (
      <g>
        <polygon points="58,0 50,14 66,14" fill="#7C3AED" />
        <circle cx="58" cy="0" r="2.2" fill="#F59E0B" />
      </g>
    );
  }
  if (hat === "princess") {
    return (
      <g>
        <polygon points="46,14 50,4 54,14 58,2 62,14 66,4 70,14" fill="#EC4899" />
        <circle cx="58" cy="3" r="1.8" fill="#FDE68A" />
      </g>
    );
  }
  if (hat === "cowboy") {
    return (
      <g>
        <ellipse cx="58" cy="14" rx="16" ry="4" fill="#7A5230" />
        <rect x="50" y="4" width="16" height="10" rx="3" fill="#5C3B1F" />
      </g>
    );
  }
  if (hat === "wizard") {
    return (
      <g>
        <polygon points="58,-2 49,15 67,15" fill="#4C1D95" />
        <circle cx="58" cy="7" r="1.6" fill="#FDE68A" />
      </g>
    );
  }
  if (hat === "chef") {
    return (
      <g>
        <rect x="51" y="8" width="14" height="8" fill="#F8FAFC" />
        <ellipse cx="58" cy="7" rx="10" ry="7" fill="#FFFFFF" stroke="#CBD5E1" />
      </g>
    );
  }
  if (hat === "rainbow") {
    return (
      <g>
        <path d="M46 14 Q58 0 70 14" fill="none" stroke="#EF4444" strokeWidth="2" />
        <path d="M48 14 Q58 3 68 14" fill="none" stroke="#F59E0B" strokeWidth="2" />
        <path d="M50 14 Q58 6 66 14" fill="none" stroke="#22C55E" strokeWidth="2" />
      </g>
    );
  }
  if (hat === "sunflower_hat") {
    return (
      <g>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <ellipse key={a} cx={62 + 5.6 * Math.cos((a * Math.PI) / 180)} cy={9 + 5.6 * Math.sin((a * Math.PI) / 180)} rx="2.6" ry="1.5" transform={"rotate(" + a + " " + (62 + 5.6 * Math.cos((a * Math.PI) / 180)) + " " + (9 + 5.6 * Math.sin((a * Math.PI) / 180)) + ")"} fill="#FACC15" stroke="#92400E" strokeWidth="0.5" />
        ))}
        <circle cx="62" cy="9" r="3.6" fill="#7C2D12" stroke="#431407" strokeWidth="0.5" />
        <path d="M58 17 Q62 13 66 17" fill="none" stroke="#15803D" strokeWidth="1.4" />
      </g>
    );
  }
  if (hat === "explorer_hat") {
    return (
      <g>
        <ellipse cx="62" cy="17" rx="16" ry="3.6" fill="#D6C29A" stroke="#6B5B3A" strokeWidth="0.9" />
        <path d="M52 17 Q52 5 62 5 Q72 5 72 17 Z" fill="#E7D7B1" stroke="#6B5B3A" strokeWidth="0.9" />
        <rect x="52.3" y="12.5" width="19.4" height="2.8" fill="#6B5B3A" />
      </g>
    );
  }
  if (hat === "shape_crown") {
    return (
      <g>
        <polygon points="51,17 51,6 56,11 62,3 68,11 73,6 73,17" fill="#FDE68A" stroke="#92400E" strokeWidth="0.9" strokeLinejoin="round" />
        <circle cx="55.5" cy="14" r="1.8" fill="#FFFFFF" stroke="#92400E" strokeWidth="0.6" />
        <polygon points="62,10.5 64.2,15 59.8,15" fill="#FFFFFF" stroke="#92400E" strokeWidth="0.6" />
        <rect x="66.8" y="12.3" width="3.4" height="3.4" fill="#FFFFFF" stroke="#92400E" strokeWidth="0.6" />
      </g>
    );
  }
  if (hat === "measure_crown") {
    return (
      <g>
        <polygon points="51,17 51,5 56.5,10 62,2 67.5,10 73,5 73,17" fill="#FDE68A" stroke="#92400E" strokeWidth="0.9" strokeLinejoin="round" />
        <rect x="51" y="12.5" width="22" height="4.5" fill="#FACC15" stroke="#854D0E" strokeWidth="0.7" />
        {[53, 55, 57, 59, 61, 63, 65, 67, 69, 71].map((x, i) => (
          <line key={x} x1={x} y1="12.5" x2={x} y2={i % 2 === 0 ? 15.5 : 14.3} stroke="#854D0E" strokeWidth="0.5" />
        ))}
      </g>
    );
  }
  if (hat === "garden_hat") {
    return (
      <g>
        <ellipse cx="62" cy="17" rx="18" ry="4.5" fill="#E8C766" stroke="#8A6A1E" strokeWidth="0.9" />
        <path d="M52 17 Q52 3 62 3 Q72 3 72 17 Z" fill="#F2D98A" stroke="#8A6A1E" strokeWidth="0.9" />
        <rect x="52" y="11.5" width="20" height="3.2" fill="#8A6A1E" />
        <circle cx="68.5" cy="9" r="2" fill="#FFFFFF" stroke="#8A6A1E" strokeWidth="0.5" />
        <circle cx="71" cy="11.5" r="2" fill="#FFFFFF" stroke="#8A6A1E" strokeWidth="0.5" />
        <circle cx="69.5" cy="11" r="1" fill="#F59E0B" />
      </g>
    );
  }
  return (
    <g>
      <polygon points="46,14 50,5 54,14 58,1 62,14 66,5 70,14" fill="#EAB308" />
      <circle cx="50" cy="6" r="1.5" fill="#EF4444" />
      <circle cx="58" cy="2.5" r="1.6" fill="#38BDF8" />
      <circle cx="66" cy="6" r="1.5" fill="#A855F7" />
    </g>
  );
}

function Heart(props: { x: number; y: number }) {
  const x = props.x;
  const y = props.y;
  const d =
    "M" + x + " " + (y + 4.5) +
    " C" + (x - 5) + " " + (y + 1) + " " + (x - 3.5) + " " + (y - 3) + " " + x + " " + (y - 0.5) +
    " C" + (x + 3.5) + " " + (y - 3) + " " + (x + 5) + " " + (y + 1) + " " + x + " " + (y + 4.5) + " Z";
  return <path d={d} fill="#EC4899" stroke="#831843" strokeWidth="0.8" />;
}

function FaceMark(props: { face: string }) {
  const f = props.face;
  if (f === "sunglasses") {
    return (
      <g>
        <line x1="52" y1="24" x2="59" y2="24.5" stroke="#111827" strokeWidth="1.2" />
        <rect x="59" y="22" width="8" height="6" rx="2" fill="#111827" />
        <rect x="68.5" y="22" width="5.5" height="6" rx="2" fill="#111827" />
        <line x1="67" y1="24" x2="68.5" y2="24" stroke="#111827" strokeWidth="1.2" />
        <line x1="60.5" y1="23.5" x2="63" y2="23.5" stroke="#FFFFFF" strokeWidth="0.8" />
      </g>
    );
  }
  if (f === "hearts") {
    return (
      <g>
        <line x1="52" y1="25" x2="59" y2="25" stroke="#831843" strokeWidth="1" />
        <Heart x={63.5} y={25} />
        <Heart x={71} y={25} />
      </g>
    );
  }
  if (f === "shape_glasses") {
    return (
      <g>
        <line x1="52" y1="24.5" x2="59" y2="25" stroke="#1F2937" strokeWidth="1" />
        <polygon points="59,28.6 63.4,20.4 67.8,28.6" fill="#E0F2FE" fillOpacity="0.55" stroke="#1F2937" strokeWidth="1.2" strokeLinejoin="round" />
        <line x1="67.8" y1="25.2" x2="68.8" y2="25.2" stroke="#1F2937" strokeWidth="1.2" />
        <circle cx="72" cy="25" r="3.2" fill="#E0F2FE" fillOpacity="0.55" stroke="#1F2937" strokeWidth="1.2" />
      </g>
    );
  }
  if (f === "smart_glasses") {
    return (
      <g>
        <line x1="52" y1="24.5" x2="60" y2="25" stroke="#78350F" strokeWidth="1" />
        <circle cx="63.6" cy="25" r="3.6" fill="#FEF3C7" fillOpacity="0.5" stroke="#78350F" strokeWidth="1.3" />
        <line x1="67.2" y1="25" x2="68.6" y2="25" stroke="#78350F" strokeWidth="1.2" />
        <circle cx="71.6" cy="25" r="3" fill="#FEF3C7" fillOpacity="0.5" stroke="#78350F" strokeWidth="1.3" />
      </g>
    );
  }
  if (f === "mustache") {
    return (
      <path
        d="M65 37 Q67 33.5 71 36 Q75 33.5 77 37 Q75 39.5 71 37.6 Q67 39.5 65 37 Z"
        fill="#2B1B0E"
      />
    );
  }
  return null;
}

function CapeBack(props: { neck: string }) {
  if (props.neck !== "cape") return null;
  return (
    <g>
      <path d="M56 36 Q40 30 6 44 L10 58 Q30 50 54 46 Z" fill="#DC2626" stroke="#7F1D1D" strokeWidth="1" />
      <path d="M14 50 L18 46 L20 51 L25 50 L21 54 L22 58 L18 55 L14 57 L15 53 L12 51 Z" fill="#FDE047" />
    </g>
  );
}

function NeckMark(props: { neck: string }) {
  const n = props.neck;
  if (n === "bowtie") {
    return (
      <g>
        <polygon points="52,38 58,42 52,46" fill="#7C3AED" stroke="#3B0764" strokeWidth="0.8" />
        <polygon points="64,38 58,42 64,46" fill="#7C3AED" stroke="#3B0764" strokeWidth="0.8" />
        <circle cx="58" cy="42" r="2" fill="#3B0764" />
      </g>
    );
  }
  if (n === "scarf") {
    return (
      <g>
        <rect x="50" y="37" width="22" height="6" rx="3" fill="#2563EB" stroke="#1E3A8A" strokeWidth="0.8" />
        <rect x="54" y="41" width="5" height="12" rx="2" fill="#2563EB" stroke="#1E3A8A" strokeWidth="0.8" />
        <line x1="56" y1="37" x2="56" y2="43" stroke="#FFFFFF" strokeWidth="1.2" />
        <line x1="62" y1="37" x2="62" y2="43" stroke="#FFFFFF" strokeWidth="1.2" />
        <line x1="68" y1="37" x2="68" y2="43" stroke="#FFFFFF" strokeWidth="1.2" />
        <line x1="54" y1="49" x2="59" y2="49" stroke="#FFFFFF" strokeWidth="1.2" />
      </g>
    );
  }
  if (n === "pearls") {
    const pts = [
      [52, 39],
      [55, 41.2],
      [58, 42.6],
      [61, 43.2],
      [64, 43],
      [67, 42],
      [70, 40.4],
    ];
    return (
      <g>
        {pts.map((p, i) => (
          <circle key={i} cx={p[0]} cy={p[1]} r="1.6" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="0.6" />
        ))}
      </g>
    );
  }
  if (n === "cape") {
    return <circle cx="56" cy="38.5" r="2.4" fill="#FDE047" stroke="#7F1D1D" strokeWidth="0.8" />;
  }
  if (n === "leaf_necklace") {
    return (
      <g>
        <path d="M50 37 Q60 47 71 37" fill="none" stroke="#3F6212" strokeWidth="0.8" />
        {[[52.5, 40], [56, 42.6], [60, 43.6], [64, 42.8], [67.8, 40.4]].map((p, i) => (
          <ellipse key={i} cx={p[0]} cy={p[1] + 1.5} rx="1.6" ry="2.8" fill="#86EFAC" stroke="#166534" strokeWidth="0.6" />
        ))}
      </g>
    );
  }
  if (n === "shape_scarf") {
    return (
      <g>
        <rect x="49" y="36" width="23" height="6" rx="2.5" fill="#FDE68A" stroke="#7C2D12" strokeWidth="0.8" />
        {[52, 57, 62, 67].map((x, i) => (i % 2 === 0 ? <rect key={x} x={x} y="37.2" width="3.4" height="3.4" fill="#FFFFFF" stroke="#7C2D12" strokeWidth="0.5" /> : <circle key={x} cx={x + 1.7} cy="38.9" r="1.7" fill="#FFFFFF" stroke="#7C2D12" strokeWidth="0.5" />))}
        <rect x="55" y="41" width="6" height="13" rx="1.5" fill="#FDE68A" stroke="#7C2D12" strokeWidth="0.8" />
        <polygon points="58,43 60,47 56,47" fill="#FFFFFF" stroke="#7C2D12" strokeWidth="0.5" />
        <rect x="56.5" y="49" width="3" height="3" fill="#FFFFFF" stroke="#7C2D12" strokeWidth="0.5" />
      </g>
    );
  }
  if (n === "tape_scarf") {
    return (
      <g>
        <rect x="50" y="37" width="22" height="6" rx="3" fill="#FACC15" stroke="#854D0E" strokeWidth="0.8" />
        <rect x="54" y="41" width="6" height="14" rx="1.5" fill="#FACC15" stroke="#854D0E" strokeWidth="0.8" />
        {[53, 56, 59, 62, 65, 68].map((x) => (
          <line key={x} x1={x} y1="37" x2={x} y2={x % 2 === 0 ? 40 : 42} stroke="#854D0E" strokeWidth="0.6" />
        ))}
        {[44, 47, 50, 53].map((y) => (
          <line key={y} x1="54" y1={y} x2={y % 2 === 0 ? 57 : 58} y2={y} stroke="#854D0E" strokeWidth="0.6" />
        ))}
      </g>
    );
  }
  if (n === "clock_medal") {
    return (
      <g>
        <polygon points="51,37 58,47 65,37 62,37 58,42 54,37" fill="#475569" stroke="#1E293B" strokeWidth="0.6" />
        <circle cx="58" cy="52" r="6.5" fill="#FDE68A" stroke="#92400E" strokeWidth="1" />
        <circle cx="58" cy="52" r="4.8" fill="#FFFFFF" stroke="#92400E" strokeWidth="0.5" />
        <line x1="58" y1="52" x2="58" y2="48.6" stroke="#1F2937" strokeWidth="0.9" strokeLinecap="round" />
        <line x1="58" y1="52" x2="60.6" y2="52" stroke="#1F2937" strokeWidth="1.2" strokeLinecap="round" />
      </g>
    );
  }
  return null;
}

function HoldMark(props: { hold: string }) {
  const h = props.hold;
  if (h === "balloon") {
    return (
      <g>
        <path d="M48 56 Q38 40 32 18" fill="none" stroke="#475569" strokeWidth="0.8" />
        <ellipse cx="31" cy="11" rx="6" ry="7.5" fill="#EF4444" stroke="#7F1D1D" strokeWidth="0.8" />
        <polygon points="30,18 32,18 31,20" fill="#EF4444" />
        <ellipse cx="29" cy="8" rx="1.5" ry="2.5" fill="#FFFFFF" opacity="0.7" />
      </g>
    );
  }
  if (h === "icecream") {
    return (
      <g>
        <polygon points="63,45 73,45 68,58" fill="#D97706" stroke="#78350F" strokeWidth="0.8" />
        <line x1="65" y1="48" x2="71" y2="48" stroke="#78350F" strokeWidth="0.6" />
        <line x1="66" y1="51" x2="70" y2="51" stroke="#78350F" strokeWidth="0.6" />
        <circle cx="68" cy="42" r="5" fill="#F9A8D4" stroke="#9D174D" strokeWidth="0.8" />
        <circle cx="68" cy="36.5" r="1.6" fill="#DC2626" />
      </g>
    );
  }
  if (h === "umbrella") {
    return (
      <g>
        <line x1="40" y1="12" x2="40" y2="52" stroke="#334155" strokeWidth="1.2" />
        <path d="M40 52 Q40 56 43 56" fill="none" stroke="#334155" strokeWidth="1.2" />
        <path d="M29 13 Q40 -1 51 13 Q48.2 11 45.5 13 Q42.7 11 40 13 Q37.3 11 34.5 13 Q31.8 11 29 13 Z" fill="#0EA5E9" stroke="#0C4A6E" strokeWidth="0.8" />
      </g>
    );
  }
  if (h === "bee_buddy") {
    return (
      <g>
        <path d="M60 52 Q70 44 76 42" fill="none" stroke="#475569" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
        <ellipse cx="77" cy="35" rx="3.2" ry="2.4" fill="#FFFFFF" fillOpacity="0.8" stroke="#334155" strokeWidth="0.5" />
        <ellipse cx="81" cy="35.5" rx="3" ry="2.2" fill="#FFFFFF" fillOpacity="0.8" stroke="#334155" strokeWidth="0.5" />
        <ellipse cx="79" cy="41" rx="5.4" ry="3.8" fill="#FACC15" stroke="#1F2937" strokeWidth="0.8" />
        <path d="M77.5 37.5 L77.5 44.5 M80.5 37.5 L80.5 44.5" stroke="#1F2937" strokeWidth="1.3" />
        <circle cx="83.2" cy="40.2" r="0.8" fill="#1F2937" />
      </g>
    );
  }
  if (h === "tulips") {
    return (
      <g>
        <path d="M58 56 Q66 50 72 38 M58 56 Q70 52 80 44 M58 56 Q64 46 64 36" fill="none" stroke="#15803D" strokeWidth="1.2" />
        {[[72, 37], [80.5, 43], [64, 35]].map((p, i) => (
          <path key={i} d={"M" + (p[0] - 3) + " " + p[1] + " L" + (p[0] - 3) + " " + (p[1] - 4.5) + " L" + (p[0] - 1.5) + " " + (p[1] - 2.5) + " L" + p[0] + " " + (p[1] - 5) + " L" + (p[0] + 1.5) + " " + (p[1] - 2.5) + " L" + (p[0] + 3) + " " + (p[1] - 4.5) + " L" + (p[0] + 3) + " " + p[1] + " Q" + p[0] + " " + (p[1] + 3) + " " + (p[0] - 3) + " " + p[1] + " Z"} fill="#F9A8D4" stroke="#9D174D" strokeWidth="0.6" />
        ))}
        <rect x="56" y="53" width="5" height="5" rx="1" fill="#FFFFFF" stroke="#475569" strokeWidth="0.6" />
      </g>
    );
  }
  if (h === "big_pencil") {
    return (
      <g transform="rotate(-30 70 48)">
        <rect x="52" y="45" width="26" height="6" fill="#FACC15" stroke="#854D0E" strokeWidth="0.8" />
        <rect x="49" y="45" width="4" height="6" fill="#F9A8D4" stroke="#854D0E" strokeWidth="0.8" />
        <polygon points="78,45 85,48 78,51" fill="#FDE68A" stroke="#854D0E" strokeWidth="0.8" strokeLinejoin="round" />
        <polygon points="83,47.1 85,48 83,48.9" fill="#1F2937" />
      </g>
    );
  }
  if (h === "coin_purse") {
    return (
      <g>
        <path d="M70 46 L84 46 Q88 58 77 60 Q66 58 70 46 Z" fill="#C084FC" stroke="#581C87" strokeWidth="0.9" />
        <path d="M70.5 46 Q77 42 83.5 46" fill="none" stroke="#475569" strokeWidth="1.2" />
        <circle cx="74" cy="44.5" r="1.2" fill="#E5E7EB" stroke="#475569" strokeWidth="0.5" />
        <circle cx="80" cy="44.5" r="1.2" fill="#E5E7EB" stroke="#475569" strokeWidth="0.5" />
        <circle cx="86" cy="56" r="3" fill="#FDE68A" stroke="#92400E" strokeWidth="0.7" />
        <text x="86" y="57.4" textAnchor="middle" fontSize="3.6" fontWeight="700" fill="#92400E">¢</text>
      </g>
    );
  }
  if (h === "magnifier") {
    return (
      <g>
        <line x1="60" y1="57" x2="73" y2="47" stroke="#78350F" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="78" cy="42" r="6.5" fill="#E0F2FE" fillOpacity="0.6" stroke="#334155" strokeWidth="1.6" />
        <path d="M74.5 39.5 Q76 37.5 78.5 37" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeLinecap="round" />
      </g>
    );
  }
  if (h === "hourglass") {
    return (
      <g>
        <rect x="71" y="38" width="14" height="2" rx="1" fill="#92400E" />
        <rect x="71" y="57" width="14" height="2" rx="1" fill="#92400E" />
        <path d="M73 40 L83 40 L78.6 48.5 L83 57 L73 57 L77.4 48.5 Z" fill="#E0F2FE" stroke="#334155" strokeWidth="0.8" strokeLinejoin="round" />
        <path d="M75.6 44 L80.4 44 L78 47.6 Z M74.4 56.2 Q78 51.5 81.6 56.2 Z" fill="#FCD34D" />
      </g>
    );
  }
  if (h === "watering_can") {
    return (
      <g>
        <path d="M57 50 Q50 52 57 58" fill="none" stroke="#475569" strokeWidth="1.6" />
        <rect x="56" y="47" width="14" height="12" rx="2" fill="#94A3B8" stroke="#334155" strokeWidth="0.9" />
        <polygon points="70,51 79,43 81,45.5 70,56" fill="#94A3B8" stroke="#334155" strokeWidth="0.9" />
        <ellipse cx="63" cy="47" rx="7" ry="1.6" fill="#CBD5E1" stroke="#334155" strokeWidth="0.6" />
        <path d="M83 47 Q84.5 49.5 83 51 Q81.5 49.5 83 47 Z M80 52 Q81.5 54.5 80 56 Q78.5 54.5 80 52 Z M85 54 Q86.5 56.5 85 58 Q83.5 56.5 85 54 Z" fill="#7DD3FC" stroke="#0369A1" strokeWidth="0.4" />
      </g>
    );
  }
  if (h === "wand") {
    return (
      <g>
        <line x1="49" y1="56" x2="60" y2="46" stroke="#1F2937" strokeWidth="1.6" />
        <polygon points="62,39 63.4,43 67.6,43 64.2,45.5 65.5,49.5 62,47 58.5,49.5 59.8,45.5 56.4,43 60.6,43" fill="#FDE047" stroke="#A16207" strokeWidth="0.7" />
      </g>
    );
  }
  return null;
}

function Capy(props: { hat: string; face?: string; neck?: string; hold?: string; size?: number; hop?: boolean }) {
  const size = props.size ? props.size : 86;
  const face = props.face ? props.face : "none";
  const neck = props.neck ? props.neck : "none";
  const hold = props.hold ? props.hold : "none";
  return (
    <div
      style={{
        display: "inline-flex",
        transform: props.hop ? "translateY(-8px)" : "none",
        transition: "transform 400ms ease",
      }}
    >
      <svg width={size} height={size * 0.82} viewBox="0 0 78 64" style={{ overflow: "visible" }}>
        <CapeBack neck={neck} />
        <ellipse cx="36" cy="40" rx="30" ry="18" fill="#A0703F" />
        <rect x="52" y="18" width="22" height="22" rx="10" fill="#A0703F" />
        <ellipse cx="56" cy="17" rx="4" ry="3.5" fill="#7A5230" />
        <circle cx="64" cy="26" r="2.6" fill="#2B1B0E" />
        <ellipse cx="73" cy="33" rx="3" ry="2.4" fill="#5C3B1F" />
        <rect x="16" y="52" width="7" height="9" rx="3" fill="#7A5230" />
        <rect x="44" y="52" width="7" height="9" rx="3" fill="#7A5230" />
        <NeckMark neck={neck} />
        <FaceMark face={face} />
        <HatMark hat={props.hat} />
        <HoldMark hold={hold} />
      </svg>
    </div>
  );
}

/* ---------- Mermaid friend art (friendly generic cartoon) ---------- */

const GRADS: { [id: string]: string[] } = {
  h_rainbow: ["#EF4444", "#F59E0B", "#FACC15", "#22C55E", "#3B82F6", "#8B5CF6"],
  h_galaxy: ["#1E1B4B", "#4C1D95", "#7C3AED", "#312E81"],
  h_cotton: ["#F9A8D4", "#F0ABFC", "#A5B4FC", "#93C5FD"],
  h_sunset: ["#FB923C", "#F97316", "#F472B6", "#C026D3"],
  m_rainbowtail: ["#EF4444", "#F59E0B", "#22C55E", "#3B82F6", "#8B5CF6"],
  m_goldtail: ["#FDE68A", "#F59E0B", "#FCD34D", "#B45309"],
};

function GradDef(props: { id: string }) {
  const stops = GRADS[props.id];
  if (!stops) return null;
  return (
    <linearGradient id={"g-" + props.id} x1="0" y1="0" x2="0" y2="1">
      {stops.map((c, i) => (
        <stop key={i} offset={String(i / (stops.length - 1))} stopColor={c} />
      ))}
    </linearGradient>
  );
}

function hairFill(id: string): string {
  if (GRADS[id]) return "url(#g-" + id + ")";
  const it = findM(id);
  return it && it.color ? it.color : "#F472B6";
}

function MHead(props: { id: string }) {
  const id = props.id;
  if (id === "m_shellcrown") {
    return (
      <g>
        <path d="M38 22 Q50 2 62 22 Z" fill="#FBCFE8" stroke="#9D174D" strokeWidth="1.2" />
        <path d="M50 22 L50 8 M44 21 L46 10 M56 21 L54 10" stroke="#9D174D" strokeWidth="1" />
      </g>
    );
  }
  if (id === "m_starfish") {
    return (
      <polygon
        points="66,18 68.5,23.5 74,24 70,28 71.5,33.5 66,30.5 60.5,33.5 62,28 58,24 63.5,23.5"
        fill="#FB923C"
        stroke="#9A3412"
        strokeWidth="1"
      />
    );
  }
  if (id === "m_tiara") {
    return (
      <g>
        <path d="M34 24 Q50 12 66 24" fill="none" stroke="#E5E7EB" strokeWidth="2" />
        {[36, 42, 50, 58, 64].map((x, i) => (
          <circle key={i} cx={x} cy={i === 2 ? 14 : i === 1 || i === 3 ? 17 : 21} r={i === 2 ? 3.2 : 2.4} fill="#FFFFFF" stroke="#64748B" strokeWidth="0.8" />
        ))}
      </g>
    );
  }
  if (id === "m_moon") {
    return (
      <g>
        <path d="M30 20 A8 8 0 1 0 40 30 A6 6 0 1 1 30 20 Z" fill="#FDE68A" stroke="#92400E" strokeWidth="1" />
        <polygon points="41,16 42.2,19 45,19.3 42.8,21.2 43.5,24 41,22.4 38.5,24 39.2,21.2 37,19.3 39.8,19" fill="#FEF3C7" stroke="#92400E" strokeWidth="0.6" />
      </g>
    );
  }
  if (id === "m_flowercrown") {
    return (
      <g>
        <path d="M33 26 Q50 10 67 26" fill="none" stroke="#15803D" strokeWidth="2.4" strokeLinecap="round" />
        {[[35, 24], [42, 18], [50, 15.5], [58, 18], [65, 24]].map((p, i) => (
          <g key={i}>
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cx={p[0] + 3.4 * Math.cos(((a - 90) * Math.PI) / 180)} cy={p[1] + 3.4 * Math.sin(((a - 90) * Math.PI) / 180)} r="2.2" fill="#FFFFFF" stroke="#9D174D" strokeWidth="0.6" />
            ))}
            <circle cx={p[0]} cy={p[1]} r="1.8" fill="#FACC15" stroke="#92400E" strokeWidth="0.5" />
          </g>
        ))}
      </g>
    );
  }
  if (id === "m_queen") {
    return (
      <g>
        <polygon points="34,24 36,8 43,17 50,4 57,17 64,8 66,24" fill="#FACC15" stroke="#92400E" strokeWidth="1.2" />
        <circle cx="50" cy="6" r="2.6" fill="#38BDF8" stroke="#075985" strokeWidth="0.6" />
        <circle cx="36" cy="10" r="2" fill="#F472B6" />
        <circle cx="64" cy="10" r="2" fill="#A78BFA" />
        <rect x="40" y="19" width="20" height="3" rx="1.5" fill="#FDE68A" />
      </g>
    );
  }
  return null;
}

function MNeck(props: { id: string }) {
  const id = props.id;
  if (id === "m_pearls") {
    return (
      <g>
        {[41, 44.5, 48, 51.5, 55, 58.5].map((x, i) => (
          <circle key={i} cx={x + 0.5} cy={56 + (i === 0 || i === 5 ? 0 : i === 1 || i === 4 ? 1.6 : 2.3)} r="1.9" fill="#FFFFFF" stroke="#64748B" strokeWidth="0.6" />
        ))}
      </g>
    );
  }
  if (id === "m_shellnecklace") {
    return (
      <g>
        <path d="M41 55 Q50 62 59 55" fill="none" stroke="#7C2D12" strokeWidth="0.9" />
        <path d="M46.5 64 Q50 56 53.5 64 Z" fill="#FDBA74" stroke="#7C2D12" strokeWidth="0.8" />
      </g>
    );
  }
  if (id === "m_seaglass") {
    return (
      <g>
        <path d="M41 55 Q50 62 59 55" fill="none" stroke="#334155" strokeWidth="0.9" />
        <rect x="43.5" y="57" width="3" height="3" rx="1" fill="#5EEAD4" stroke="#134E4A" strokeWidth="0.5" />
        <rect x="48.5" y="59" width="3" height="3" rx="1" fill="#93C5FD" stroke="#1E3A8A" strokeWidth="0.5" />
        <rect x="53.5" y="57" width="3" height="3" rx="1" fill="#A7F3D0" stroke="#065F46" strokeWidth="0.5" />
      </g>
    );
  }
  if (id === "m_gem") {
    return (
      <g>
        <path d="M41 55 Q50 62 59 55" fill="none" stroke="#B45309" strokeWidth="1" />
        <path d="M50 58 L54 62 L50 68 L46 62 Z" fill="#38BDF8" stroke="#075985" strokeWidth="0.9" />
      </g>
    );
  }
  return null;
}

function MHold(props: { id: string }) {
  const id = props.id;
  if (id === "m_bubblewand") {
    return (
      <g>
        <line x1="74" y1="62" x2="80" y2="44" stroke="#A855F7" strokeWidth="2" strokeLinecap="round" />
        <circle cx="81.5" cy="40" r="4.5" fill="none" stroke="#A855F7" strokeWidth="1.8" />
        <circle cx="88" cy="32" r="3" fill="#E0F2FE" stroke="#0284C7" strokeWidth="0.8" />
        <circle cx="92" cy="24" r="2" fill="#E0F2FE" stroke="#0284C7" strokeWidth="0.8" />
      </g>
    );
  }
  if (id === "m_sparkleruler") {
    return (
      <g>
        <g transform="rotate(18 80 50)">
          <rect x="75" y="22" width="10" height="50" rx="1.5" fill="#FDE68A" stroke="#92400E" strokeWidth="1" />
          {[28, 33, 38, 43, 48, 53, 58, 63].map((y, i) => (
            <line key={y} x1="75" y1={y} x2={i % 2 === 0 ? 81 : 79} y2={y} stroke="#92400E" strokeWidth="0.8" />
          ))}
        </g>
        <polygon points="90,20 91.4,24 95.5,24.4 92.3,26.8 93.4,31 90,28.6 86.6,31 87.7,26.8 84.5,24.4 88.6,24" fill="#FFFFFF" stroke="#0F766E" strokeWidth="0.7" />
      </g>
    );
  }
  if (id === "m_treasure") {
    return (
      <g>
        <rect x="70" y="56" width="18" height="12" rx="2" fill="#92400E" stroke="#451A03" strokeWidth="1" />
        <path d="M70 58 Q79 49 88 58 Z" fill="#B45309" stroke="#451A03" strokeWidth="1" />
        <rect x="77.5" y="58" width="3" height="4" fill="#FACC15" />
        <circle cx="74" cy="54" r="1.6" fill="#FACC15" />
        <circle cx="84" cy="54" r="1.6" fill="#FFFFFF" />
      </g>
    );
  }
  if (id === "m_conch") {
    return (
      <g>
        <path d="M72 62 L90 48 Q94 56 86 62 Q80 66 72 62 Z" fill="#FBCFE8" stroke="#9D174D" strokeWidth="1" />
        <path d="M80 60 L88 52 M77 61 L85 55" stroke="#9D174D" strokeWidth="0.7" />
      </g>
    );
  }
  return null;
}

function Seahorse(props: { size?: number }) {
  const sz = props.size ? props.size : 40;
  return (
    <svg width={sz} height={sz * 1.4} viewBox="0 0 30 42" aria-label="Seahorse pet">
      <g>
        <animateTransform attributeName="transform" type="translate" values="0 0; 0 -3; 0 0" dur="2.4s" repeatCount="indefinite" />
        <path d="M10 18 Q4 21 9 26 Z" fill="#FDE68A" stroke="#9A3412" strokeWidth="0.9" />
        <path d="M15 28 Q11 37 17 38 Q22 38 21 33 Q20 30 17 31.5" fill="none" stroke="#9A3412" strokeWidth="4.6" strokeLinecap="round" />
        <path d="M15 28 Q11 37 17 38 Q22 38 21 33 Q20 30 17 31.5" fill="none" stroke="#FDBA74" strokeWidth="2.8" strokeLinecap="round" />
        <ellipse cx="15" cy="21" rx="5.5" ry="8.5" fill="#FDBA74" stroke="#9A3412" strokeWidth="1" />
        <path d="M13 15 Q15 21 13 27 M15.5 15 Q17.5 21 15.5 27" fill="none" stroke="#9A3412" strokeWidth="0.6" opacity="0.6" />
        <rect x="18" y="8.6" width="9" height="3.6" rx="1.8" fill="#FDBA74" stroke="#9A3412" strokeWidth="1" />
        <circle cx="16" cy="10" r="5.2" fill="#FDBA74" stroke="#9A3412" strokeWidth="1" />
        <path d="M12 6 L13 3 L15 5.2 L16.5 2.5 L17.6 5.4" fill="#FDE68A" stroke="#9A3412" strokeWidth="0.8" />
        <circle cx="17.2" cy="9.4" r="1.3" fill="#2B1B0E" />
        <circle cx="17.6" cy="9" r="0.4" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

function Dolphin(props: { size?: number }) {
  const sz = props.size ? props.size : 56;
  return (
    <svg width={sz} height={sz * 0.7} viewBox="0 0 60 42" aria-label="Dolphin friend">
      <g>
        <animateTransform attributeName="transform" type="translate" values="0 0; 0 -4; 0 0" dur="2s" repeatCount="indefinite" />
        <path d="M6 26 Q14 10 34 12 Q48 13 54 22 Q50 24 46 23 Q40 30 26 30 Q18 30 12 28 L4 34 L6 26 Z" fill="#7DD3FC" stroke="#075985" strokeWidth="1.2" />
        <path d="M28 12 L32 4 L36 13" fill="#7DD3FC" stroke="#075985" strokeWidth="1.2" />
        <circle cx="44" cy="18" r="1.4" fill="#0C4A6E" />
        <path d="M46 22 Q49 23 52 22" fill="none" stroke="#075985" strokeWidth="0.9" />
      </g>
    </svg>
  );
}

function CoralCastle(props: { size?: number }) {
  const sz = props.size ? props.size : 70;
  return (
    <svg width={sz} height={sz} viewBox="0 0 60 60" aria-label="Coral castle">
      <rect x="10" y="26" width="40" height="30" fill="#FDA4AF" stroke="#9F1239" strokeWidth="1.2" />
      <rect x="6" y="16" width="12" height="40" fill="#FB7185" stroke="#9F1239" strokeWidth="1.2" />
      <rect x="42" y="16" width="12" height="40" fill="#FB7185" stroke="#9F1239" strokeWidth="1.2" />
      <polygon points="6,16 12,6 18,16" fill="#C084FC" stroke="#6B21A8" strokeWidth="1" />
      <polygon points="42,16 48,6 54,16" fill="#C084FC" stroke="#6B21A8" strokeWidth="1" />
      <polygon points="22,26 30,12 38,26" fill="#C084FC" stroke="#6B21A8" strokeWidth="1" />
      <path d="M25 56 L25 44 Q30 38 35 44 L35 56 Z" fill="#7F1D1D" />
      <circle cx="12" cy="30" r="2" fill="#FEF3C7" />
      <circle cx="48" cy="30" r="2" fill="#FEF3C7" />
    </svg>
  );
}

function Trophy(props: { size?: number }) {
  const sz = props.size ? props.size : 44;
  return (
    <svg width={sz} height={sz} viewBox="0 0 40 40" aria-label="Mermaid Queen trophy">
      <path d="M11 6 L29 6 L28 16 Q27 24 20 25 Q13 24 12 16 Z" fill="#FACC15" stroke="#92400E" strokeWidth="1.2" />
      <path d="M11 9 Q4 9 6 15 Q8 19 12 18 M29 9 Q36 9 34 15 Q32 19 28 18" fill="none" stroke="#92400E" strokeWidth="1.4" />
      <rect x="17" y="25" width="6" height="6" fill="#EAB308" />
      <rect x="12" y="31" width="16" height="5" rx="1.5" fill="#92400E" />
      <polygon points="20,9 21.5,13 25.5,13 22.3,15.5 23.5,19.5 20,17 16.5,19.5 17.7,15.5 14.5,13 18.5,13" fill="#FEF3C7" />
    </svg>
  );
}

function Mermaid(props: {
  hair: string;
  head?: string;
  neck?: string;
  tail?: string;
  hold?: string;
  size?: number;
  hop?: boolean;
  seahorse?: boolean;
  dolphin?: boolean;
}) {
  const size = props.size ? props.size : 86;
  const tail = props.tail ? props.tail : "none";
  const hf = hairFill(props.hair);
  const tailFill = GRADS[tail] ? "url(#g-" + tail + ")" : "#14B8A6";
  const skin = "#F7D2B0";
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "flex-end",
        gap: 2,
        transform: props.hop ? "translateY(-8px)" : "none",
        transition: "transform 400ms ease",
      }}
    >
      {props.dolphin ? <Dolphin size={size * 0.5} /> : null}
      <svg width={size * 0.78} height={size} viewBox="0 0 100 128" style={{ overflow: "visible" }} aria-label={MERMAID_NAME + " the Mermaid"}>
        <defs>
          <GradDef id={props.hair} />
          <GradDef id={tail} />
        </defs>
        <path d="M30 40 Q22 14 50 12 Q78 14 70 40 L76 80 Q66 86 60 74 L40 74 Q34 86 24 80 Z" fill={hf} stroke="#00000033" strokeWidth="1" />
        {props.hair === "h_galaxy" ? (
          <g fill="#FFFFFF">
            <circle cx="30" cy="62" r="1" />
            <circle cx="70" cy="56" r="1.2" />
            <circle cx="66" cy="72" r="0.9" />
            <circle cx="33" cy="48" r="0.8" />
          </g>
        ) : null}
        <path d="M38 76 L62 76 Q67 98 57 113 Q53 119 55 125 L45 125 Q44 112 40 101 Q35 88 38 76 Z" fill={tailFill} stroke="#134E4A" strokeWidth="1.2" />
        <path d="M50 121 Q37 125 30 136 Q45 135 50 128 Q55 135 70 136 Q63 125 50 121 Z" fill={tailFill} stroke="#134E4A" strokeWidth="1.2" />
        <path d="M43 88 Q46 91 49 88 M51 88 Q54 91 57 88 M45 99 Q48 102 51 99 M47 110 Q50 113 53 110" fill="none" stroke="#134E4A" strokeWidth="0.8" opacity="0.6" />
        {tail === "m_sparkletail" || tail === "m_goldtail" ? (
          <g fill="#FFFFFF" stroke="#0F766E" strokeWidth="0.4">
            <polygon points="44,92 45,94.5 47.5,95 45,96 44,98.5 43,96 40.5,95 43,94.5" />
            <polygon points="56,100 57,102.5 59.5,103 57,104 56,106.5 55,104 52.5,103 55,102.5" />
            <polygon points="50,82 50.8,84 52.8,84.4 50.8,85.2 50,87.2 49.2,85.2 47.2,84.4 49.2,84" />
            <polygon points="48,116 48.8,118 50.8,118.4 48.8,119.2 48,121.2 47.2,119.2 45.2,118.4 47.2,118" />
          </g>
        ) : null}
        <path d="M40 54 Q50 58 60 54 L63 78 L37 78 Z" fill={skin} />
        <path d="M37 76 Q43 73 50 76 Q57 73 63 76 L63 80 L37 80 Z" fill="#0F766E" />
        <path d="M41 58 Q30 68 34 80" fill="none" stroke={skin} strokeWidth="6" strokeLinecap="round" />
        <path d="M59 58 Q70 68 74 62" fill="none" stroke={skin} strokeWidth="6" strokeLinecap="round" />
        <path d="M40 66 Q45 58 50 66 Q45 69 40 66 Z" fill="#C4B5FD" stroke="#5B21B6" strokeWidth="0.9" />
        <path d="M50 66 Q55 58 60 66 Q55 69 50 66 Z" fill="#C4B5FD" stroke="#5B21B6" strokeWidth="0.9" />
        <rect x="46" y="48" width="8" height="8" fill={skin} />
        <circle cx="50" cy="37" r="16" fill={skin} />
        <path d="M33 36 Q34 19 50 20 Q66 19 67 36 Q61 27 50 29 Q39 27 33 36 Z" fill={hf} />
        <ellipse cx="44" cy="38" rx="2.3" ry="2.8" fill="#2B1B0E" />
        <ellipse cx="56" cy="38" rx="2.3" ry="2.8" fill="#2B1B0E" />
        <circle cx="44.8" cy="37" r="0.8" fill="#FFFFFF" />
        <circle cx="56.8" cy="37" r="0.8" fill="#FFFFFF" />
        <circle cx="40" cy="44" r="2.6" fill="#F9A8D4" opacity="0.6" />
        <circle cx="60" cy="44" r="2.6" fill="#F9A8D4" opacity="0.6" />
        <path d="M45 45 Q50 49 55 45" fill="none" stroke="#7C2D12" strokeWidth="1.4" strokeLinecap="round" />
        <MNeck id={props.neck ? props.neck : "none"} />
        <MHead id={props.head ? props.head : "none"} />
        <MHold id={props.hold ? props.hold : "none"} />
      </svg>
      {props.seahorse ? <Seahorse size={size * 0.34} /> : null}
    </div>
  );
}

function HairSwatch(props: { id: string }) {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <defs>
        <GradDef id={props.id} />
      </defs>
      <circle cx="17" cy="17" r="15" fill={hairFill(props.id)} stroke="#334155" strokeWidth="2" />
    </svg>
  );
}

/* Small picture of a prize, used for the "next prize" silhouette. */
function PrizeArt(props: { id: string; size: number }) {
  const id = props.id;
  const sz = props.size;
  const ci = findItem(id);
  if (ci) {
    return (
      <Capy
        hat={ci.slot === "hat" ? id : "none"}
        face={ci.slot === "face" ? id : "none"}
        neck={ci.slot === "neck" ? id : "none"}
        hold={ci.slot === "hold" ? id : "none"}
        size={sz}
      />
    );
  }
  const m = findM(id);
  if (!m) return null;
  if (m.slot === "pet") return id === "dolphin" ? <Dolphin size={sz} /> : <Seahorse size={sz * 0.7} />;
  if (id === "castle") return <CoralCastle size={sz} />;
  if (id === "ocean") return <div style={{ fontSize: sz * 0.6, lineHeight: 1 }}>🌊</div>;
  return (
    <Mermaid
      hair={m.slot === "hair" ? id : "h_pink"}
      head={m.slot === "mhead" ? id : "none"}
      neck={m.slot === "mneck" ? id : "none"}
      tail={m.slot === "mtail" ? id : "none"}
      hold={m.slot === "mhold" ? id : "none"}
      size={sz}
    />
  );
}

function Boats(props: { v: Visual; only?: string }) {
  const theme = useGrokTheme();
  const v = props.v;
  const rods: number[] = [];
  const cubes: number[] = [];
  for (let i = 0; i < v.tens; i++) rods.push(i);
  for (let i = 0; i < v.ones; i++) cubes.push(i);
  const tensCap = v.showCounts
    ? v.tens + (v.tens === 1 ? " ten (long boat)" : " tens (long boats)")
    : "tens (long boats)";
  const onesCap = v.showCounts
    ? v.ones + (v.ones === 1 ? " one (little capy)" : " ones (little capys)")
    : "ones (little capys)";
  const capStyle: CSSProperties = { fontSize: 13, fontWeight: 600, color: theme.text.secondary, marginTop: 6, textAlign: "center" };
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      {v.label ? <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>{v.label}</div> : null}
      <div style={{ display: "flex", gap: 16, alignItems: "flex-end", justifyContent: "center" }}>
        {props.only === "ones" ? null : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          {rods.length === 0 ? (
            <div style={{ fontSize: 13, color: theme.text.tertiary, padding: "8px 4px" }}>no long boats</div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateRows: "repeat(" + Math.min(5, rods.length) + ", auto)",
                gridAutoFlow: "column",
                gap: 4,
              }}
            >
              {rods.map((i) => (
                <div
                  key={"t" + i}
                  title="long boat = 10"
                  style={{
                    width: 58,
                    height: 18,
                    borderRadius: "4px 4px 12px 12px",
                    background: theme.fill.accent,
                    border: "2px solid " + theme.text.primary,
                    color: theme.text.onPrimary,
                    fontSize: 12,
                    fontWeight: 700,
                    lineHeight: "18px",
                    textAlign: "center",
                  }}
                >
                  10
                </div>
              ))}
            </div>
          )}
          <div style={capStyle}>{tensCap}</div>
        </div>
        )}
        {props.only === "tens" ? null : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          {cubes.length === 0 ? (
            <div style={{ fontSize: 13, color: theme.text.tertiary, padding: "8px 4px" }}>no little capys</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(" + Math.min(5, cubes.length) + ", 22px)", gap: 4 }}>
              {cubes.map((i) => (
                <div
                  key={"o" + i}
                  title="little capy = 1"
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 9999,
                    background: theme.fill.primary,
                    border: "2px solid " + theme.text.primary,
                    color: theme.text.onPrimary,
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: "18px",
                    textAlign: "center",
                  }}
                >
                  1
                </div>
              ))}
            </div>
          )}
          <div style={capStyle}>{onesCap}</div>
        </div>
        )}
      </div>
    </div>
  );
}

function DigitBoard(props: { n: number }) {
  const theme = useGrokTheme();
  const t = Math.floor(props.n / 10);
  const o = props.n % 10;
  const col: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    padding: 10,
    borderRadius: theme.radius.lg,
    border: "2px dashed " + theme.border.strong,
    minWidth: 130,
  };
  return (
    <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap" }}>
      <div style={col}>
        <div style={{ fontSize: 44, fontWeight: 800 }}>{t}</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: theme.text.secondary, marginBottom: 6 }}>tens place · long boats</div>
        <Boats v={{ label: "", tens: t, ones: 0, showCounts: true }} only="tens" />
      </div>
      <div style={col}>
        <div style={{ fontSize: 44, fontWeight: 800 }}>{o}</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: theme.text.secondary, marginBottom: 6 }}>ones place · little capys</div>
        <Boats v={{ label: "", tens: 0, ones: o, showCounts: true }} only="ones" />
      </div>
    </div>
  );
}

/* ============ Batch 4 art: all drawn in code, no color-only meaning ============ */

const INK = "#3B2A1A";
const PAPER = "#FDE9C8";
const PAPER2 = "#FFF4DD";
const PAPER3 = "#E9CFA4";

const POLYS: { [g: string]: number[][] } = {
  triangle: [[50, 12], [90, 84], [10, 84]],
  square: [[16, 16], [84, 16], [84, 84], [16, 84]],
  rectangle: [[6, 28], [94, 28], [94, 72], [6, 72]],
  rhombus: [[50, 14], [92, 50], [50, 86], [8, 50]],
  trapezoid: [[32, 22], [68, 22], [94, 78], [6, 78]],
  pentagon: [[50, 10], [90, 40], [75, 88], [25, 88], [10, 40]],
  hexagon: [[28, 14], [72, 14], [94, 50], [72, 86], [28, 86], [6, 50]],
  octagon: [[34, 8], [66, 8], [92, 34], [92, 66], [66, 92], [34, 92], [8, 66], [8, 34]],
  parallelogram: [[30, 26], [96, 26], [70, 74], [4, 74]],
  rtriangle: [[14, 12], [14, 88], [88, 88]],
  rtrap: [[12, 18], [58, 18], [90, 82], [12, 82]],
  house: [[50, 8], [90, 44], [90, 90], [10, 90], [10, 44]],
};

function starPoints(): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 42 : 18;
    const a = (-90 + i * 36) * (Math.PI / 180);
    pts.push((50 + r * Math.cos(a)).toFixed(1) + "," + (54 + r * Math.sin(a)).toFixed(1));
  }
  return pts.join(" ");
}

function MarkBadge(props: { x: number; y: number; n: number }) {
  /* a plain dot to touch while counting (no number, so the count is never given away) */
  return <circle cx={props.x} cy={props.y} r="6.5" fill="#FFFFFF" stroke={INK} strokeWidth="3" />;
}

/* One 100x100 picture of a shape, solid, or little symbol. marks: numbers on the sides or corners (shown as a hint). */
function GlyphSvg(props: { g: string; size: number; mark?: "none" | "sides" | "corners" }) {
  const g = props.g;
  const sw = 4;
  const common = { fill: PAPER, stroke: INK, strokeWidth: sw, strokeLinejoin: "round" as const };
  let body: ReactNode = null;
  const poly = POLYS[g];
  if (poly) {
    body = <polygon points={poly.map((p) => p[0] + "," + p[1]).join(" ")} {...common} />;
  } else if (g === "circle") {
    body = <circle cx="50" cy="50" r="38" {...common} />;
  } else if (g === "smile") {
    body = (
      <g>
        <circle cx="50" cy="50" r="40" {...common} />
        <circle cx="36" cy="40" r="5" fill={INK} />
        <circle cx="64" cy="40" r="5" fill={INK} />
        <path d="M30 60 Q50 80 70 60" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      </g>
    );
  } else if (g === "star") {
    body = <polygon points={starPoints()} {...common} />;
  } else if (g === "heart") {
    body = <path d="M50 86 C10 58 6 28 28 20 C40 16 48 24 50 32 C52 24 60 16 72 20 C94 28 90 58 50 86 Z" {...common} />;
  } else if (g === "moon") {
    body = <path d="M62 10 A40 40 0 1 0 90 68 A32 32 0 0 1 62 10 Z" {...common} />;
  } else if (g === "fish") {
    body = (
      <g>
        <polygon points="68,50 94,28 94,72" {...common} />
        <ellipse cx="42" cy="50" rx="32" ry="22" {...common} />
        <circle cx="29" cy="44" r="3.4" fill={INK} />
        <path d="M44 34 Q50 50 44 66" fill="none" stroke={INK} strokeWidth="2.5" />
      </g>
    );
  } else if (g === "flower") {
    body = (
      <g>
        {[0, 72, 144, 216, 288].map((a) => (
          <circle key={a} cx={50 + 24 * Math.cos(((a - 90) * Math.PI) / 180)} cy={50 + 24 * Math.sin(((a - 90) * Math.PI) / 180)} r="15" {...common} strokeWidth="3" />
        ))}
        <circle cx="50" cy="50" r="11" fill={PAPER3} stroke={INK} strokeWidth="3" />
      </g>
    );
  } else if (g === "leaf") {
    body = (
      <g>
        <path d="M12 88 C10 42 42 12 90 10 C90 58 58 88 12 88 Z" {...common} />
        <path d="M12 88 L66 34" fill="none" stroke={INK} strokeWidth="3" />
      </g>
    );
  } else if (g === "cube") {
    body = (
      <g strokeLinejoin="round">
        <polygon points="12,36 36,14 88,14 64,36" fill={PAPER2} stroke={INK} strokeWidth={sw} />
        <polygon points="12,36 64,36 64,88 12,88" fill={PAPER} stroke={INK} strokeWidth={sw} />
        <polygon points="64,36 88,14 88,66 64,88" fill={PAPER3} stroke={INK} strokeWidth={sw} />
      </g>
    );
  } else if (g === "sphere") {
    body = (
      <g>
        <circle cx="50" cy="50" r="38" {...common} />
        <path d="M18 56 Q50 74 82 56" fill="none" stroke={INK} strokeWidth="2" strokeDasharray="4 4" />
        <path d="M30 28 Q38 20 48 18" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" />
      </g>
    );
  } else if (g === "cone") {
    body = (
      <g strokeLinejoin="round">
        <path d="M50 8 L90 74 Q50 98 10 74 Z" fill={PAPER} stroke={INK} strokeWidth={sw} />
        <path d="M10 74 Q50 54 90 74" fill="none" stroke={INK} strokeWidth="2" strokeDasharray="4 4" />
      </g>
    );
  } else if (g === "cylinder") {
    body = (
      <g>
        <path d="M14 24 L14 76 Q50 98 86 76 L86 24" fill={PAPER} stroke={INK} strokeWidth={sw} />
        <ellipse cx="50" cy="24" rx="36" ry="13" fill={PAPER2} stroke={INK} strokeWidth={sw} />
      </g>
    );
  }
  const marks: ReactNode[] = [];
  if (poly && props.mark && props.mark !== "none") {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      if (props.mark === "corners") marks.push(<MarkBadge key={i} x={poly[i][0]} y={poly[i][1]} n={i + 1} />);
      else {
        const nx = poly[(i + 1) % n];
        marks.push(<MarkBadge key={i} x={(poly[i][0] + nx[0]) / 2} y={(poly[i][1] + nx[1]) / 2} n={i + 1} />);
      }
    }
  }
  return (
    <svg width={props.size} height={props.size} viewBox="0 0 100 100" aria-hidden="true" style={{ overflow: "visible" }}>
      {body}
      {marks}
    </svg>
  );
}

/* Balance-scale objects (100x100). Shapes and outlines only. */
function ObjSvg(props: { o: string; size: number }) {
  const o = props.o;
  const st = { fill: PAPER, stroke: INK, strokeWidth: 4, strokeLinejoin: "round" as const };
  let body: ReactNode = null;
  if (o === "feather") {
    body = (
      <g>
        <path d="M16 88 C14 50 40 16 86 12 C84 54 58 84 16 88 Z" {...st} />
        <path d="M14 90 L72 30" fill="none" stroke={INK} strokeWidth="3" />
        <path d="M34 66 L26 52 M46 54 L40 38 M58 44 L54 28" fill="none" stroke={INK} strokeWidth="2" />
      </g>
    );
  } else if (o === "balloon") {
    body = (
      <g>
        <ellipse cx="50" cy="38" rx="26" ry="30" {...st} />
        <polygon points="44,68 56,68 50,76" {...st} />
        <path d="M50 76 Q58 84 48 90 Q42 94 50 98" fill="none" stroke={INK} strokeWidth="2.5" />
        <path d="M38 24 Q40 18 46 16" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      </g>
    );
  } else if (o === "apple") {
    body = (
      <g>
        <path d="M50 28 C26 14 8 36 14 60 C20 84 40 92 50 86 C60 92 80 84 86 60 C92 36 74 14 50 28 Z" {...st} />
        <path d="M50 28 Q50 16 56 8" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        <path d="M54 18 Q66 8 74 16 Q64 24 54 18 Z" {...st} strokeWidth="3" />
      </g>
    );
  } else if (o === "rock") {
    body = (
      <g>
        <polygon points="10,78 18,46 38,26 64,22 86,42 92,74 70,88 30,88" {...st} />
        <path d="M38 26 L44 48 L34 62 M64 22 L58 42 L70 60 M44 48 L58 42" fill="none" stroke={INK} strokeWidth="2.5" />
      </g>
    );
  } else if (o === "watermelon") {
    body = (
      <g>
        <ellipse cx="50" cy="54" rx="42" ry="34" {...st} />
        <path d="M30 24 Q20 54 30 84 M50 20 Q44 54 50 88 M70 24 Q80 54 70 84" fill="none" stroke={INK} strokeWidth="2.5" />
      </g>
    );
  } else if (o === "brick") {
    body = (
      <g>
        <rect x="8" y="26" width="84" height="48" rx="3" {...st} />
        <path d="M8 50 L92 50 M36 26 L36 50 M64 26 L64 50 M22 50 L22 74 M50 50 L50 74 M78 50 L78 74" fill="none" stroke={INK} strokeWidth="2.5" />
      </g>
    );
  }
  return (
    <svg width={props.size} height={props.size} viewBox="0 0 100 100" aria-hidden="true" style={{ overflow: "visible" }}>
      {body}
    </svg>
  );
}

function PencilSvg(props: { w: number }) {
  const w = props.w;
  return (
    <svg width={w + 16} height="28" viewBox={"0 0 " + (w + 16) + " 28"} aria-hidden="true" style={{ display: "block" }}>
      <rect x="2" y="4" width="14" height="20" rx="3" fill={PAPER3} stroke={INK} strokeWidth="3" />
      <rect x="16" y="4" width={w - 14} height="20" fill={PAPER} stroke={INK} strokeWidth="3" />
      <polygon points={(w + 2) + ",4 " + (w + 14) + ",14 " + (w + 2) + ",24"} fill={PAPER2} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <polygon points={(w + 10) + ",11 " + (w + 14) + ",14 " + (w + 10) + ",17"} fill={INK} />
    </svg>
  );
}

function FlowerSvg(props: { h: number }) {
  const h = props.h;
  const total = h + 34;
  return (
    <svg width="60" height={total} viewBox={"0 0 60 " + total} aria-hidden="true" style={{ display: "block" }}>
      <line x1="30" y1="30" x2="30" y2={total - 2} stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <path d={"M30 " + (total - 18) + " Q46 " + (total - 30) + " 50 " + (total - 42) + " Q36 " + (total - 38) + " 30 " + (total - 18) + " Z"} fill={PAPER} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cx={30 + 11 * Math.cos(((a - 90) * Math.PI) / 180)} cy={17 + 11 * Math.sin(((a - 90) * Math.PI) / 180)} r="8" fill={PAPER} stroke={INK} strokeWidth="2.5" />
      ))}
      <circle cx="30" cy="17" r="6" fill={PAPER3} stroke={INK} strokeWidth="2.5" />
    </svg>
  );
}

function DotGroup(props: { n: number }) {
  const n = props.n;
  const dots: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    dots.push(<circle key={i} cx={14 + col * 22} cy={14 + row * 22} r="8" fill={PAPER} stroke={INK} strokeWidth="3" />);
  }
  return (
    <svg width="120" height="52" viewBox="0 0 120 52" aria-hidden="true">
      {dots}
    </svg>
  );
}

function CoinSvg(props: { name: string; size: number; value?: boolean; label?: boolean }) {
  const r = props.name === "dime" ? 26 : props.name === "penny" ? 31 : props.name === "quarter" ? 40 : 36;
  const val = COIN_VALUE[props.name] + "¢";
  const w = 84;
  return (
    <svg width={props.size} height={props.size * (props.label === false ? 0.85 : 1.1)} viewBox={"0 0 " + w + " " + (props.label === false ? 82 : 98)} aria-hidden="true">
      <circle cx="42" cy="41" r={r} fill={props.name === "nickel" ? PAPER2 : PAPER} stroke={INK} strokeWidth="4" />
      <circle cx="42" cy="41" r={r - 6} fill="none" stroke={INK} strokeWidth="1.5" strokeDasharray="2 3" />
      {props.value ? (
        <text x="42" y="48" textAnchor="middle" fontSize={props.name === "dime" ? 16 : 20} fontWeight="700" fill={INK}>
          {val}
        </text>
      ) : (
        <text x="42" y="48" textAnchor="middle" fontSize="20" fontWeight="700" fill={INK}>
          ¢
        </text>
      )}
      {props.label === false ? null : (
        <text x="42" y="94" textAnchor="middle" fontSize="16" fontWeight="700" fill={INK}>
          {props.name}
        </text>
      )}
    </svg>
  );
}

function ClockSvg(props: { h: number; full: boolean; size: number; m?: number; fine?: boolean }) {
  const mm = props.m ? props.m : 0;
  const ang = (((props.h % 12) + mm / 60) * 30 * Math.PI) / 180;
  const mang = (mm * 6 * Math.PI) / 180;
  const nums: ReactNode[] = [];
  const ticks: ReactNode[] = [];
  for (let i = 1; i <= 12; i++) {
    const a = (i * 30 * Math.PI) / 180;
    if (props.full || i % 3 === 0) {
      nums.push(
        <text key={i} x={50 + 34 * Math.sin(a)} y={54 + 34 * -Math.cos(a)} textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}>
          {i}
        </text>,
      );
    }
    ticks.push(<line key={"t" + i} x1={50 + 42 * Math.sin(a)} y1={50 - 42 * Math.cos(a)} x2={50 + 46 * Math.sin(a)} y2={50 - 46 * Math.cos(a)} stroke={INK} strokeWidth="2" />);
  }
  if (props.fine) {
    for (let k = 0; k < 60; k++) {
      if (k % 5 === 0) continue;
      const a = (k * 6 * Math.PI) / 180;
      ticks.push(<line key={"f" + k} x1={50 + 44 * Math.sin(a)} y1={50 - 44 * Math.cos(a)} x2={50 + 46.5 * Math.sin(a)} y2={50 - 46.5 * Math.cos(a)} stroke={INK} strokeWidth="1" />);
    }
  }
  return (
    <svg width={props.size} height={props.size} viewBox="0 0 100 100" aria-label="clock" role="img">
      <circle cx="50" cy="50" r="47" fill={PAPER2} stroke={INK} strokeWidth="4" />
      {ticks}
      {nums}
      <line x1="50" y1="50" x2={50 + 26 * Math.sin(mang)} y2={50 - 26 * Math.cos(mang)} stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <line x1="50" y1="50" x2={50 + 17 * Math.sin(ang)} y2={50 - 17 * Math.cos(ang)} stroke={INK} strokeWidth="6.5" strokeLinecap="round" />
      <circle cx="50" cy="50" r="4" fill={INK} />
    </svg>
  );
}

/* A drawn answer button face. Choice strings that start with "@" come here. */
function choiceKind(c: string): { kind: string; val: string } {
  const body = c.slice(1);
  const i = body.indexOf(":");
  return { kind: body.slice(0, i), val: body.slice(i + 1).split("#")[0] };
}

function choiceLabel(c: string): string {
  const k = choiceKind(c);
  if (k.kind === "g") return SHAPE_NAMES[k.val] || k.val;
  if (k.kind === "len") return "pencil, " + k.val + " long";
  if (k.kind === "hgt") return "flower, " + k.val + " tall";
  if (k.kind === "grp") return "group of " + k.val + " dots";
  if (k.kind === "obj") return k.val;
  if (k.kind === "clock") return k.val.indexOf(":") > 0 ? "clock showing " + clockText(k.val) : k.val + " o'clock clock";
  if (k.kind === "frac") {
    const f = k.val.split(":");
    return f[0] + " cut into " + f[1] + (f[3] === "e" ? " equal" : " unequal") + " parts" + (f[2] !== "0" ? ", " + f[2] + " shaded" : "");
  }
  if (k.kind === "sym") {
    const f = k.val.split(":");
    return f[0] + " with a fold line";
  }
  if (k.kind === "coins") return k.val.split(".").join(", ");
  if (k.kind === "coin") return k.val;
  return k.val;
}

function ChoiceFace(props: { c: string }) {
  const k = choiceKind(props.c);
  if (k.kind === "g") return <GlyphSvg g={k.val} size={84} />;
  if (k.kind === "len") return <PencilSvg w={Math.round(parseInt(k.val, 10) * 2.4)} />;
  if (k.kind === "hgt") return <FlowerSvg h={Math.round(parseInt(k.val, 10) * 1.4)} />;
  if (k.kind === "grp") return <DotGroup n={parseInt(k.val, 10)} />;
  if (k.kind === "obj") return <ObjSvg o={k.val} size={92} />;
  if (k.kind === "clock") {
    const hm = k.val.split(":");
    return <ClockSvg h={parseInt(hm[0], 10)} m={hm.length > 1 ? parseInt(hm[1], 10) : 0} full={true} size={hm.length > 1 ? 120 : 104} />;
  }
  if (k.kind === "frac") {
    const f = k.val.split(":");
    return <FracSvg shape={f[0]} n={parseInt(f[1], 10)} shade={parseInt(f[2], 10)} eq={f[3] === "e"} size={96} />;
  }
  if (k.kind === "sym") {
    const f = k.val.split(":");
    return <SymSvg g={f[0]} ok={f[1] === "1"} size={96} />;
  }
  if (k.kind === "coins") return <CoinSet names={k.val.split(".")} />;
  if (k.kind === "coin") return <CoinSvg name={k.val} size={92} />;
  return <span>{k.val}</span>;
}

/* The big picture above a question. hint: 0..2 (more help appears as the grown-up hint level goes up). */
function clockText(v: string): string {
  const hm = v.split(":");
  const m = parseInt(hm[1], 10);
  return hm[0] + ":" + (m < 10 ? "0" : "") + m;
}

function ArtView(props: { art: Art; hint: number }) {
  const a = props.art;
  const two = ArtView2(props);
  if (two) return two;
  if (a.k === "shape") {
    return (
      <div style={{ display: "flex", justifyContent: "center" }}>
        <GlyphSvg g={a.g} size={170} mark={props.hint >= 2 ? a.mark : "none"} />
      </div>
    );
  }
  if (a.k === "seq") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {a.items.map((g, i) =>
          i === a.hole ? (
            <svg key={i} width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="empty box">
              <rect x="4" y="4" width="56" height="56" rx="10" fill="#FFFFFF" stroke={INK} strokeWidth="4" strokeDasharray="8 6" />
              <text x="32" y="43" textAnchor="middle" fontSize="32" fontWeight="700" fill={INK}>
                ?
              </text>
            </svg>
          ) : i > a.hole ? null : (
            <GlyphSvg key={i} g={g} size={62} />
          ),
        )}
      </div>
    );
  }
  if (a.k === "grow") {
    const cell = 18;
    const maxN = Math.max.apply(null, a.counts.concat([4]));
    const hgt = maxN * cell + 8;
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", gap: 22, minHeight: hgt }}>
        {a.counts.map((n, i) => (
          <svg key={i} width="54" height={hgt} viewBox={"0 0 54 " + hgt} aria-label={n < 0 ? "tower with a question mark" : "tower of " + n + " blocks"} role="img">
            {n < 0 ? (
              <g>
                <rect x="4" y={hgt - 4 - 4 * cell} width="46" height={4 * cell} rx="6" fill="#FFFFFF" stroke={INK} strokeWidth="3" strokeDasharray="7 5" />
                <text x="27" y={hgt - 4 - 2 * cell + 10} textAnchor="middle" fontSize="30" fontWeight="700" fill={INK}>
                  ?
                </text>
              </g>
            ) : (
              range(n).map((j) => (
                <rect key={j} x="6" y={hgt - 4 - (j + 1) * cell + 1} width="42" height={cell - 2} rx="3" fill={PAPER} stroke={INK} strokeWidth="2.5" />
              ))
            )}
          </svg>
        ))}
      </div>
    );
  }
  if (a.k === "scene") {
    const cx = 120;
    const cy = 100;
    let tx = cx;
    let ty = cy;
    if (a.pos === "above") ty = 32;
    else if (a.pos === "below") ty = 170;
    else tx = a.side === "left" ? 34 : 206;
    const tsz = 54;
    return (
      <div style={{ display: "flex", justifyContent: "center" }}>
        <svg width="340" height="283" viewBox="0 0 240 200" role="img" aria-label="a picture with two things in it">
          {a.ref === "box" ? (
            <g>
              <rect x="82" y="68" width="76" height="64" rx="4" fill={PAPER3} stroke={INK} strokeWidth="4" />
              <path d="M82 88 L158 88 M120 68 L120 88" stroke={INK} strokeWidth="3" fill="none" />
            </g>
          ) : (
            <g transform={"translate(" + (cx - 34) + " " + (cy - 34) + ")"}>
              <GlyphSvg g={a.ref} size={68} />
            </g>
          )}
          <g transform={"translate(" + (tx - tsz / 2) + " " + (ty - tsz / 2) + ")"}>
            <GlyphSvg g={a.item} size={tsz} />
          </g>
        </svg>
      </div>
    );
  }
  if (a.k === "balance") {
    const dy = a.tilt === "none" ? 0 : 15;
    const ly = 46 + (a.tilt === "left" ? dy : -dy);
    const ry = 46 + (a.tilt === "right" ? dy : -dy);
    const lx = 40;
    const rx = 200;
    const pan = (x: number, y: number, o: string) => (
      <g>
        <line x1={x} y1={y} x2={x - 26} y2={y + 56} stroke={INK} strokeWidth="2.5" />
        <line x1={x} y1={y} x2={x + 26} y2={y + 56} stroke={INK} strokeWidth="2.5" />
        <path d={"M" + (x - 34) + " " + (y + 56) + " L" + (x + 34) + " " + (y + 56) + " Q" + x + " " + (y + 74) + " " + (x - 34) + " " + (y + 56) + " Z"} fill={PAPER3} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <g transform={"translate(" + (x - 24) + " " + (y + 6) + ")"}>
          <ObjSvg o={o} size={48} />
        </g>
      </g>
    );
    return (
      <div style={{ display: "flex", justifyContent: "center" }}>
        <svg width="380" height="253" viewBox="0 0 240 160" role="img" aria-label="a balance scale">
          <polygon points="120,40 104,150 136,150" fill={PAPER3} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <line x1={lx} y1={ly} x2={rx} y2={ry} stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <circle cx="120" cy="46" r="7" fill={PAPER} stroke={INK} strokeWidth="3" />
          {pan(lx, ly, a.left)}
          {pan(rx, ry, a.right)}
        </svg>
      </div>
    );
  }
  if (a.k === "units") {
    const maxN = a.rows.reduce((m, r) => Math.max(m, r.n), 1);
    const u = maxN > 9 ? 24 : 30;
    const W = maxN * u + 16;
    const rowH = 76;
    return (
      <div style={{ display: "flex", justifyContent: "center", overflowX: "auto" }}>
        <svg width={Math.max(W, 120) * 1.6} height={(a.rows.length * rowH + 4) * 1.6} viewBox={"0 0 " + Math.max(W, 120) + " " + (a.rows.length * rowH + 4)} role="img" aria-label="an object with a row of units under it">
          {a.rows.map((r, ri) => {
            const y0 = ri * rowH + 4;
            return (
              <g key={ri}>
                {r.obj === "pencil" ? (
                  <g>
                    <rect x="8" y={y0} width={r.n * u - u * 0.6} height="22" fill={PAPER} stroke={INK} strokeWidth="3" />
                    <polygon points={(8 + r.n * u - u * 0.6) + "," + y0 + " " + (8 + r.n * u) + "," + (y0 + 11) + " " + (8 + r.n * u - u * 0.6) + "," + (y0 + 22)} fill={PAPER2} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
                    <rect x="8" y={y0} width="10" height="22" fill={PAPER3} stroke={INK} strokeWidth="3" />
                  </g>
                ) : (
                  <g>
                    <rect x="8" y={y0} width={r.n * u} height="24" rx="8" fill={PAPER3} stroke={INK} strokeWidth="3" />
                    <ellipse cx={8 + r.n * u} cy={y0 + 12} rx="5" ry="12" fill={PAPER} stroke={INK} strokeWidth="3" />
                    <path d={"M18 " + (y0 + 8) + " L" + (8 + r.n * u - 14) + " " + (y0 + 8) + " M22 " + (y0 + 16) + " L" + (8 + r.n * u - 20) + " " + (y0 + 16)} stroke={INK} strokeWidth="1.5" fill="none" />
                  </g>
                )}
                {range(r.n).map((j) =>
                  a.unit === "cube" ? (
                    <rect key={j} x={8 + j * u + 1} y={y0 + 30} width={u - 2} height={u - 2} rx="3" fill={PAPER} stroke={INK} strokeWidth="2.5" />
                  ) : (
                    <g key={j} transform={"translate(" + (8 + j * u) + " " + (y0 + 28) + ") scale(" + (u / 78) + ")"}>
                      <ellipse cx="36" cy="40" rx="30" ry="18" fill="#A0703F" stroke={INK} strokeWidth="3" />
                      <rect x="52" y="18" width="22" height="22" rx="10" fill="#A0703F" stroke={INK} strokeWidth="3" />
                      <circle cx="64" cy="26" r="3" fill={INK} />
                    </g>
                  ),
                )}
              </g>
            );
          })}
        </svg>
      </div>
    );
  }
  if (a.k === "graph") {
    const rowH = 40;
    const hmax = a.rows.reduce((m, r) => Math.max(m, r.n), 1);
    const W = 56 + (a.tally ? Math.ceil(hmax / 5) * 36 : hmax * 28) + 10;
    return (
      <div style={{ display: "flex", justifyContent: "center", overflowX: "auto" }}>
        <svg width={Math.max(W, 200) * 1.7} height={(a.rows.length * rowH + 6) * 1.7} viewBox={"0 0 " + Math.max(W, 200) + " " + (a.rows.length * rowH + 6)} role="img" aria-label={a.tally ? "tally chart" : "picture graph"}>
          {a.rows.map((r, ri) => {
            const y0 = ri * rowH + 4;
            return (
              <g key={ri}>
                <g transform={"translate(2 " + y0 + ")"}>
                  <GlyphSvg g={r.g} size={32} />
                </g>
                <line x1="44" y1={y0 - 2} x2="44" y2={y0 + 34} stroke={INK} strokeWidth="2" />
                {a.tally
                  ? range(Math.ceil(r.n / 5)).map((gi) => {
                      const cnt = Math.min(5, r.n - gi * 5);
                      const bx = 54 + gi * 36;
                      const lines: ReactNode[] = [];
                      for (let t = 0; t < Math.min(4, cnt); t++) lines.push(<line key={t} x1={bx + t * 6} y1={y0 + 2} x2={bx + t * 6} y2={y0 + 32} stroke={INK} strokeWidth="3" strokeLinecap="round" />);
                      if (cnt === 5) lines.push(<line key="s" x1={bx - 4} y1={y0 + 26} x2={bx + 24} y2={y0 + 8} stroke={INK} strokeWidth="3" strokeLinecap="round" />);
                      return <g key={gi}>{lines}</g>;
                    })
                  : range(r.n).map((j) => (
                      <g key={j} transform={"translate(" + (52 + j * 28) + " " + (y0 + 3) + ")"}>
                        <GlyphSvg g={r.g} size={26} />
                      </g>
                    ))}
              </g>
            );
          })}
        </svg>
      </div>
    );
  }
  if (a.k === "clock") {
    return (
      <div style={{ display: "flex", justifyContent: "center" }}>
        <ClockSvg h={a.h} full={a.full} size={a.fine ? 230 : 190} m={a.m} fine={a.fine} />
      </div>
    );
  }
  if (a.k !== "coins") return null;
  const many = a.coins.length > 5;
  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", gap: many ? 6 : 14, flexWrap: "wrap" }}>
      {a.coins.map((c, i) => (
        <MoneyPiece key={i} name={c.name} size={c.name === "dollar" ? 70 : many ? 76 : 96} value={c.value} />
      ))}
    </div>
  );
}

function range(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}
/* ============ Batch 5 art (50-level paths): fractions, rulers, bar graphs, pictographs, line plots, grids, money ============
   All drawn in code. Shaded parts use a striped texture AND a darker tone, so "shaded" never depends on color. */

const SHADE = "url(#capyHatch)";

function HatchDefs() {
  return (
    <defs>
      <pattern id="capyHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" fill="#9C7650" />
        <line x1="0" y1="0" x2="0" y2="8" stroke="#FFF4DD" strokeWidth="3" />
      </pattern>
    </defs>
  );
}

const UNEQ_ANG: { [n: number]: number[] } = { 2: [0, 125], 3: [0, 70, 200], 4: [0, 50, 140, 250], 6: [0, 40, 100, 150, 230, 290], 8: [0, 30, 70, 100, 160, 200, 260, 300] };
const UNEQ_W: { [n: number]: number[] } = { 2: [0.32, 0.68], 3: [0.2, 0.3, 0.5], 4: [0.14, 0.36, 0.2, 0.3], 6: [0.1, 0.22, 0.13, 0.25, 0.1, 0.2], 8: [0.08, 0.16, 0.1, 0.14, 0.12, 0.18, 0.08, 0.14] };

function wedge(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => (cx + r * Math.sin((a * Math.PI) / 180)).toFixed(2) + " " + (cy - r * Math.cos((a * Math.PI) / 180)).toFixed(2);
  const large = a1 - a0 > 180 ? 1 : 0;
  return "M" + cx + " " + cy + " L" + p(a0) + " A" + r + " " + r + " 0 " + large + " 1 " + p(a1) + " Z";
}

/* Cells (x, y, w, h) of a rectangle cut into n parts: equal grids or strips, or unequal strips. */
function fracCells(x: number, y: number, w: number, h: number, n: number, eq: boolean, grid: boolean): number[][] {
  const out: number[][] = [];
  if (eq && grid && (n === 4 || n === 6 || n === 8)) {
    const cols = n === 4 ? 2 : n === 6 ? 3 : 4;
    const rows = 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([x + (c * w) / cols, y + (r * h) / rows, w / cols, h / rows]);
    return out;
  }
  const ws = eq ? range(n).map(() => 1 / n) : UNEQ_W[n] || range(n).map(() => 1 / n);
  let cx = x;
  for (let i = 0; i < n; i++) {
    out.push([cx, y, ws[i] * w, h]);
    cx += ws[i] * w;
  }
  return out;
}

function FracSvg(props: { shape: string; n: number; shade: number; eq: boolean; size: number }) {
  const { shape, n, shade, eq } = props;
  const parts: ReactNode[] = [];
  let vb = "0 0 100 100";
  let w = props.size;
  let h = props.size;
  if (shape === "circle") {
    const angs = eq ? range(n).map((i) => (i * 360) / n) : UNEQ_ANG[n];
    for (let i = 0; i < n; i++) {
      const a0 = angs[i];
      const a1 = i + 1 < n ? angs[i + 1] : 360;
      parts.push(<path key={i} d={wedge(50, 50, 44, a0, a1)} fill={i < shade ? SHADE : PAPER} stroke={INK} strokeWidth="3" strokeLinejoin="round" />);
    }
  } else {
    let cells: number[][];
    if (shape === "bar") {
      vb = "0 0 200 52";
      w = props.size * 2;
      h = props.size * 0.52;
      cells = fracCells(4, 4, 192, 44, n, eq, false);
    } else if (shape === "rect") {
      cells = fracCells(4, 22, 92, 56, n, eq, true);
    } else {
      cells = n === 2 && eq ? fracCells(10, 10, 80, 80, 2, true, false) : fracCells(10, 10, 80, 80, n, eq, true);
    }
    cells.forEach((c, i) => parts.push(<rect key={i} x={c[0]} y={c[1]} width={c[2]} height={c[3]} fill={i < shade ? SHADE : PAPER} stroke={INK} strokeWidth="3" />));
  }
  return (
    <svg width={w} height={h} viewBox={vb} aria-hidden="true" style={{ overflow: "visible", display: "block" }}>
      <HatchDefs />
      {parts}
    </svg>
  );
}

function NumBox(props: { v: number | null; i: number }) {
  return (
    <div
      style={{
        minWidth: 64,
        height: 64,
        padding: "0 8px",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 30,
        fontWeight: 700,
        borderRadius: 12,
        border: props.v === null ? "4px dashed " + INK : "3px solid " + INK,
        background: props.v === null ? "#FFFFFF" : PAPER,
        color: INK,
      }}
    >
      {props.v === null ? "?" : props.v}
    </div>
  );
}

/* Price tag with a small picture. */
function TagSvg(props: { g: string; price: string }) {
  return (
    <svg width="150" height="118" viewBox="0 0 150 118" aria-hidden="true">
      <g transform="translate(37 0)">
        <GlyphSvg g={props.g} size={76} />
      </g>
      <path d="M22 84 L118 84 L134 101 L118 117 L22 117 Z" fill={PAPER2} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="120" cy="101" r="4" fill="#FFFFFF" stroke={INK} strokeWidth="2" />
      <text x="68" y="109" textAnchor="middle" fontSize="22" fontWeight="700" fill={INK}>
        {props.price}
      </text>
    </svg>
  );
}

function DollarSvg(props: { size: number; label?: boolean }) {
  return (
    <svg width={props.size * 1.6} height={props.size * (props.label === false ? 0.85 : 1.1)} viewBox={"0 0 134 " + (props.label === false ? 82 : 98)} aria-hidden="true">
      <rect x="4" y="14" width="126" height="58" rx="4" fill={PAPER2} stroke={INK} strokeWidth="4" />
      <rect x="12" y="21" width="110" height="44" rx="3" fill="none" stroke={INK} strokeWidth="1.5" strokeDasharray="3 3" />
      <circle cx="67" cy="43" r="15" fill={PAPER} stroke={INK} strokeWidth="2" />
      <text x="67" y="51" textAnchor="middle" fontSize="22" fontWeight="700" fill={INK}>
        $1
      </text>
      {props.label === false ? null : (
        <text x="67" y="94" textAnchor="middle" fontSize="16" fontWeight="700" fill={INK}>
          dollar
        </text>
      )}
    </svg>
  );
}

function MoneyPiece(props: { name: string; size: number; value?: boolean; label?: boolean }) {
  if (props.name === "dollar") return <DollarSvg size={props.size} label={props.label} />;
  return <CoinSvg name={props.name} size={props.size} value={props.value} label={props.label} />;
}

const RULER_OBJ: string[] = ["pencil", "crayon", "ribbon", "stick", "worm"];

function RulerObj(props: { o: string; x0: number; x1: number; y: number }) {
  const { o, x0, x1, y } = props;
  const len = x1 - x0;
  if (o === "pencil" || o === "crayon") {
    const tip = Math.min(18, len * 0.3);
    return (
      <g>
        <rect x={x0} y={y} width={len - tip} height="20" fill={o === "pencil" ? PAPER : PAPER3} stroke={INK} strokeWidth="2.5" />
        {o === "pencil" ? <rect x={x0} y={y} width="8" height="20" fill={PAPER3} stroke={INK} strokeWidth="2.5" /> : <line x1={x0 + 8} y1={y} x2={x0 + 8} y2={y + 20} stroke={INK} strokeWidth="2" />}
        <polygon points={x1 - tip + "," + y + " " + x1 + "," + (y + 10) + " " + (x1 - tip) + "," + (y + 20)} fill={PAPER2} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      </g>
    );
  }
  if (o === "ribbon") {
    return <path d={"M" + x0 + " " + y + " L" + x1 + " " + y + " L" + (x1 - 7) + " " + (y + 10) + " L" + x1 + " " + (y + 20) + " L" + x0 + " " + (y + 20) + " L" + (x0 + 7) + " " + (y + 10) + " Z"} fill={PAPER2} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />;
  }
  if (o === "worm") {
    return (
      <g>
        <rect x={x0} y={y + 2} width={len} height="16" rx="8" fill={PAPER3} stroke={INK} strokeWidth="2.5" />
        <circle cx={x1 - 7} cy={y + 8} r="2" fill={INK} />
      </g>
    );
  }
  return <rect x={x0} y={y + 3} width={len} height="14" rx="3" fill={PAPER3} stroke={INK} strokeWidth="2.5" />;
}

function rulerName(o: string): string {
  return o === "stick" ? "stick" : o;
}

/* The big picture for the batch-5 kinds. */
function ArtView2(props: { art: Art; hint: number }) {
  const a = props.art;
  const wide = (vbW: number, vbH: number, maxW: number, label: string, kids: ReactNode) => (
    <div style={{ display: "flex", justifyContent: "center" }}>
      <svg viewBox={"0 0 " + vbW + " " + vbH} role="img" aria-label={label} style={{ width: "100%", maxWidth: maxW, height: "auto", overflow: "visible" }}>
        <HatchDefs />
        {kids}
      </svg>
    </div>
  );
  if (a.k === "frac") {
    return (
      <div style={{ display: "flex", justifyContent: "center" }}>
        <FracSvg shape={a.shape} n={a.n} shade={a.shade} eq={true} size={a.shape === "bar" ? 150 : 170} />
      </div>
    );
  }
  if (a.k === "fracs") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", gap: 22, flexWrap: "wrap" }}>
        {a.items.map((it, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <FracSvg shape={it.shape} n={it.n} shade={it.shade} eq={true} size={it.shape === "bar" ? 130 : 120} />
            {it.label ? <div style={{ fontSize: 22, fontWeight: 700, color: INK }}>{it.label}</div> : null}
          </div>
        ))}
      </div>
    );
  }
  if (a.k === "nums") {
    const showJumps = props.hint >= 1 && a.jumps.length > 0;
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          {a.items.map((v, i) => (
            <NumBox key={i} v={v} i={i} />
          ))}
        </div>
        {showJumps ? (
          <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", fontSize: 18, fontWeight: 700, color: INK }}>
            {a.jumps.map((j, i) => (
              <span key={i} style={{ border: "2px dashed " + INK, borderRadius: 10, padding: "2px 10px" }}>
                {"↷ " + j}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  if (a.k === "row") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {a.gs.map((g, i) => (
          <GlyphSvg key={i} g={g} size={a.gs.length > 5 ? 56 : 72} />
        ))}
      </div>
    );
  }
  if (a.k === "scatter") {
    return wide(
      320,
      200,
      460,
      "a picture with many shapes",
      a.items.map((it, i) => (
        <g key={i} transform={"translate(" + it.x + " " + it.y + ") rotate(" + it.rot + " " + it.s / 2 + " " + it.s / 2 + ")"}>
          <GlyphSvg g={it.g} size={it.s} />
        </g>
      )),
    );
  }
  if (a.k === "compose") {
    const L = COMPOSE[a.base];
    return wide(
      120,
      110,
      260,
      "a shape made of smaller pieces",
      <g>
        <polygon points={L.outline} fill={PAPER} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        {L.cuts.map((c, i) => (
          <path key={i} d={c} fill="none" stroke={INK} strokeWidth="2.5" strokeDasharray="6 4" />
        ))}
      </g>,
    );
  }
  if (a.k === "corner") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 18 }}>
        <GlyphSvg g={a.g} size={170} />
        {props.hint >= 1 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 14, fontWeight: 700, color: INK }}>
            <svg width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">
              <rect x="8" y="8" width="54" height="54" fill={PAPER2} stroke={INK} strokeWidth="3" strokeDasharray="5 4" />
              <path d="M8 34 L34 34 L34 62" fill="none" stroke={INK} strokeWidth="3" />
            </svg>
            square corner
          </div>
        ) : null}
      </div>
    );
  }
  if (a.k === "clocks") {
    const tl = props.hint >= 1;
    const steps = a.hops;
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "center", gap: 26, flexWrap: "wrap" }}>
          {[
            { t: a.a, l: "Start" },
            { t: a.b, l: "End" },
          ].map((c, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", fontWeight: 700, fontSize: 18, color: INK }}>
              <ClockSvg h={c.t[0]} m={c.t[1]} full={true} size={150} />
              {c.l}
            </div>
          ))}
        </div>
        {tl ? (
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "center", fontSize: 15, fontWeight: 700, color: INK }}>
            {range(steps).map((i) => (
              <span key={i} style={{ border: "2px dashed " + INK, borderRadius: 999, padding: "2px 8px" }}>
                {"↷ " + a.hopLabel}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  if (a.k === "shop") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        {a.tags.map((t, i) => (
          <TagSvg key={i} g={t.g} price={t.price} />
        ))}
        {a.have.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 16, fontWeight: 700, color: INK }}>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "center", maxWidth: 300 }}>
              {a.have.map((c, i) => (
                <MoneyPiece key={i} name={c} size={c === "dollar" ? 56 : 62} value={true} label={false} />
              ))}
            </div>
            You have
          </div>
        ) : null}
      </div>
    );
  }
  if (a.k === "ruler") {
    const ppu = a.unit === "in" ? 40 : 22;
    const W = a.max * ppu + 40;
    const rows = a.objs.length;
    const H = rows * 34 + 70;
    const ry = rows * 34 + 10;
    const kids: ReactNode[] = [];
    a.objs.forEach((ob, i) => {
      kids.push(<RulerObj key={"o" + i} o={ob.o} x0={20 + ob.from * ppu} x1={20 + ob.to * ppu} y={8 + i * 34} />);
      if (props.hint >= 1) {
        kids.push(<line key={"d0" + i} x1={20 + ob.from * ppu} y1={8 + i * 34} x2={20 + ob.from * ppu} y2={ry} stroke={INK} strokeWidth="1.5" strokeDasharray="3 3" />);
        kids.push(<line key={"d1" + i} x1={20 + ob.to * ppu} y1={8 + i * 34} x2={20 + ob.to * ppu} y2={ry} stroke={INK} strokeWidth="1.5" strokeDasharray="3 3" />);
      }
    });
    kids.push(<rect key="r" x="8" y={ry} width={W - 16} height="52" rx="4" fill={PAPER2} stroke={INK} strokeWidth="3" />);
    for (let u = 0; u <= a.max; u++) {
      const x = 20 + u * ppu;
      kids.push(<line key={"t" + u} x1={x} y1={ry} x2={x} y2={ry + 20} stroke={INK} strokeWidth="2.5" />);
      kids.push(
        <text key={"n" + u} x={x} y={ry + 40} textAnchor="middle" fontSize={a.unit === "in" ? 16 : 13} fontWeight="700" fill={INK}>
          {u}
        </text>,
      );
      if (a.unit === "in" && u < a.max) kids.push(<line key={"h" + u} x1={x + ppu / 2} y1={ry} x2={x + ppu / 2} y2={ry + 11} stroke={INK} strokeWidth="1.5" />);
    }
    kids.push(
      <text key="u" x={W - 14} y={ry + 49} textAnchor="end" fontSize="11" fontWeight="700" fill={INK}>
        {a.unit === "in" ? "inches" : "centimeters"}
      </text>,
    );
    return wide(W, H, Math.min(620, W * 1.5), "a ruler with " + (rows === 1 ? "an object" : "objects") + " above it", kids);
  }
  if (a.k === "bar") {
    const n = a.rows.length;
    const top = a.top;
    const ph = 150;
    const bw = 46;
    const W = 50 + n * 70;
    const H = ph + 70;
    const y0 = 14 + ph;
    const yy = (v: number) => y0 - (v / top) * ph;
    const kids: ReactNode[] = [];
    for (let v = 0; v <= top; v += a.step) {
      kids.push(<line key={"g" + v} x1="40" y1={yy(v)} x2={W - 6} y2={yy(v)} stroke={INK} strokeWidth={v === 0 ? 3 : 1} strokeDasharray={v === 0 ? undefined : "3 4"} />);
      kids.push(
        <text key={"l" + v} x="32" y={yy(v) + 5} textAnchor="end" fontSize="14" fontWeight="700" fill={INK}>
          {v}
        </text>,
      );
    }
    kids.push(<line key="ax" x1="40" y1={y0} x2="40" y2="8" stroke={INK} strokeWidth="3" />);
    a.rows.forEach((r, i) => {
      const x = 52 + i * 70;
      kids.push(<rect key={"b" + i} x={x} y={yy(r.n)} width={bw} height={y0 - yy(r.n)} fill={SHADE} stroke={INK} strokeWidth="3" />);
      kids.push(
        <g key={"i" + i} transform={"translate(" + (x + 5) + " " + (y0 + 8) + ")"}>
          <GlyphSvg g={r.g} size={36} />
        </g>,
      );
    });
    return wide(W, H, Math.min(520, W * 1.6), "bar graph", kids);
  }
  if (a.k === "picto") {
    const rowH = 44;
    const maxIc = a.rows.reduce((m, r) => Math.max(m, r.n / a.key), 1);
    const W = Math.max(260, 60 + maxIc * 38);
    const H = a.rows.length * rowH + 46;
    const kids: ReactNode[] = [];
    a.rows.forEach((r, ri) => {
      const y = ri * rowH + 4;
      kids.push(
        <g key={"r" + ri} transform={"translate(2 " + y + ")"}>
          <GlyphSvg g={r.g} size={34} />
        </g>,
      );
      kids.push(<line key={"s" + ri} x1="46" y1={y - 2} x2="46" y2={y + 38} stroke={INK} strokeWidth="2" />);
      for (let j = 0; j < r.n / a.key; j++) {
        kids.push(
          <g key={"c" + ri + "-" + j} transform={"translate(" + (54 + j * 38) + " " + (y + 3) + ")"}>
            <GlyphSvg g="smile" size={30} />
          </g>,
        );
        if (props.hint >= 1) {
          kids.push(
            <text key={"t" + ri + "-" + j} x={54 + j * 38 + 15} y={y + 44} textAnchor="middle" fontSize="11" fontWeight="700" fill={INK}>
              {a.key}
            </text>,
          );
        }
      }
    });
    const ky = a.rows.length * rowH + 12;
    kids.push(<rect key="kb" x="2" y={ky} width="170" height="32" rx="6" fill={PAPER2} stroke={INK} strokeWidth="2" strokeDasharray="5 3" />);
    kids.push(
      <g key="kg" transform={"translate(10 " + (ky + 3) + ")"}>
        <GlyphSvg g="smile" size={26} />
      </g>,
    );
    kids.push(
      <text key="kt" x="44" y={ky + 22} fontSize="15" fontWeight="700" fill={INK}>
        {"= " + a.key + " votes"}
      </text>,
    );
    return wide(W, H, Math.min(560, W * 1.6), "picture graph with a key", kids);
  }
  if (a.k === "lineplot") {
    const n = a.hi - a.lo + 1;
    const W = 40 + n * 46;
    const maxC = a.counts.reduce((m, c) => Math.max(m, c), 1);
    const H = maxC * 22 + 70;
    const by = H - 44;
    const kids: ReactNode[] = [];
    kids.push(<line key="ax" x1="12" y1={by} x2={W - 12} y2={by} stroke={INK} strokeWidth="3" />);
    for (let i = 0; i < n; i++) {
      const x = 32 + i * 46;
      kids.push(<line key={"t" + i} x1={x} y1={by - 6} x2={x} y2={by + 6} stroke={INK} strokeWidth="2.5" />);
      kids.push(
        <text key={"n" + i} x={x} y={by + 26} textAnchor="middle" fontSize="16" fontWeight="700" fill={INK}>
          {a.lo + i}
        </text>,
      );
      for (let j = 0; j < a.counts[i]; j++) {
        kids.push(
          <text key={"x" + i + "-" + j} x={x} y={by - 12 - j * 22} textAnchor="middle" fontSize="22" fontWeight="700" fill={INK}>
            ✕
          </text>,
        );
      }
    }
    kids.push(
      <text key="u" x={W / 2} y={H - 2} textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}>
        {a.label}
      </text>,
    );
    return wide(W, H, Math.min(560, W * 1.5), "line plot", kids);
  }
  if (a.k === "grid") {
    const rows = a.cells.length;
    const cols = a.cells.reduce((m, r) => Math.max(m, r.length), 1);
    const s = 34;
    const W = cols * s + 20;
    const H = rows * s + 20;
    const on = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < a.cells[r].length && a.cells[r][c] === "1";
    const kids: ReactNode[] = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (!on(r, c)) continue;
        kids.push(<rect key={"c" + r + "-" + c} x={10 + c * s} y={10 + r * s} width={s} height={s} fill={a.show === "perim" ? PAPER2 : PAPER} stroke={INK} strokeWidth={a.show === "perim" ? 1 : 2} strokeDasharray={a.show === "perim" ? "3 3" : undefined} />);
        if (props.hint >= 1 && a.show !== "perim") kids.push(<circle key={"d" + r + "-" + c} cx={10 + c * s + s / 2} cy={10 + r * s + s / 2} r="4.5" fill={INK} />);
      }
    /* outline: every edge between an "on" cell and an "off" cell */
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (!on(r, c)) continue;
        const x = 10 + c * s;
        const y = 10 + r * s;
        const edges: Array<[number, number, number, number, boolean]> = [
          [x, y, x + s, y, !on(r - 1, c)],
          [x, y + s, x + s, y + s, !on(r + 1, c)],
          [x, y, x, y + s, !on(r, c - 1)],
          [x + s, y, x + s, y + s, !on(r, c + 1)],
        ];
        edges.forEach((e, i) => {
          if (!e[4]) return;
          kids.push(<line key={"e" + r + "-" + c + "-" + i} x1={e[0]} y1={e[1]} x2={e[2]} y2={e[3]} stroke={INK} strokeWidth="4" strokeLinecap="round" />);
          if (props.hint >= 1 && a.show === "perim") kids.push(<circle key={"m" + r + "-" + c + "-" + i} cx={(e[0] + e[2]) / 2} cy={(e[1] + e[3]) / 2} r="4.5" fill="#FFFFFF" stroke={INK} strokeWidth="2.5" />);
        });
      }
    if (props.hint >= 2 && a.show === "rows") {
      for (let r = 0; r < rows; r++) kids.push(<rect key={"rb" + r} x="6" y={10 + r * s + 3} width={cols * s + 8} height={s - 6} rx="8" fill="none" stroke={INK} strokeWidth="2" strokeDasharray="6 4" />);
    }
    return wide(W, H, Math.min(440, W * 2.2), a.show === "perim" ? "a shape on a grid, count around the outside" : "a shape made of squares", kids);
  }
  if (a.k === "rectlab") {
    const sc = 160 / Math.max(a.w, a.h);
    const rw = Math.max(50, a.w * sc);
    const rh = Math.max(40, a.h * sc);
    const W = rw + 120;
    const H = rh + 80;
    const x = 60;
    const y = 36;
    return wide(
      W,
      H,
      Math.min(420, W * 1.6),
      "a rectangle with its sides labeled",
      <g>
        <rect x={x} y={y} width={rw} height={rh} fill={PAPER} stroke={INK} strokeWidth="4" />
        <text x={x + rw / 2} y={y - 10} textAnchor="middle" fontSize="18" fontWeight="700" fill={INK}>
          {a.w + " " + a.unit}
        </text>
        <text x={x + rw / 2} y={y + rh + 26} textAnchor="middle" fontSize="18" fontWeight="700" fill={INK}>
          {a.labelAll ? a.w + " " + a.unit : ""}
        </text>
        <text x={x - 8} y={y + rh / 2 + 6} textAnchor="end" fontSize="18" fontWeight="700" fill={INK}>
          {a.h + " " + a.unit}
        </text>
        <text x={x + rw + 8} y={y + rh / 2 + 6} textAnchor="start" fontSize="18" fontWeight="700" fill={INK}>
          {a.labelAll ? a.h + " " + a.unit : ""}
        </text>
      </g>,
    );
  }
  return null;
}

/* Shapes made of pieces (dashed lines show the pieces). */
const COMPOSE: { [k: string]: { outline: string; cuts: string[] } } = {
  sq2tri: { outline: "20,10 100,10 100,90 20,90", cuts: ["M20 90 L100 10"] },
  sq4tri: { outline: "20,10 100,10 100,90 20,90", cuts: ["M20 90 L100 10", "M20 10 L100 90"] },
  rect2sq: { outline: "4,30 116,30 116,86 4,86", cuts: ["M60 30 L60 86"] },
  rect3sq: { outline: "4,38 116,38 116,76 4,76", cuts: ["M41.3 38 L41.3 76", "M78.7 38 L78.7 76"] },
  hex6tri: { outline: "35,10 85,10 110,55 85,100 35,100 10,55", cuts: ["M35 10 L85 100", "M85 10 L35 100", "M10 55 L110 55"] },
  hex3rho: { outline: "35,10 85,10 110,55 85,100 35,100 10,55", cuts: ["M60 55 L35 10", "M60 55 L110 55", "M60 55 L35 100"] },
  hex2trap: { outline: "35,10 85,10 110,55 85,100 35,100 10,55", cuts: ["M10 55 L110 55"] },
  tri4tri: { outline: "60,8 112,100 8,100", cuts: ["M34 54 L86 54", "M34 54 L60 100", "M86 54 L60 100"] },
};
const COMPOSE_INFO: { [k: string]: { whole: string; piece: string; n: number } } = {
  sq2tri: { whole: "square", piece: "triangle", n: 2 },
  sq4tri: { whole: "square", piece: "triangle", n: 4 },
  rect2sq: { whole: "rectangle", piece: "square", n: 2 },
  rect3sq: { whole: "rectangle", piece: "square", n: 3 },
  hex6tri: { whole: "hexagon", piece: "triangle", n: 6 },
  hex3rho: { whole: "hexagon", piece: "rhombus", n: 3 },
  hex2trap: { whole: "hexagon", piece: "trapezoid", n: 2 },
  tri4tri: { whole: "triangle", piece: "triangle", n: 4 },
};

/* A fold line on a shape: through the middle (matching halves) or not. */
function SymSvg(props: { g: string; ok: boolean; size: number }) {
  const lines: { [g: string]: [string, string] } = {
    square: ["M50 8 L50 92", "M34 8 L34 92"],
    rectangle: ["M50 20 L50 80", "M6 28 L94 72"],
    heart: ["M50 14 L50 92", "M34 14 L34 92"],
    circle: ["M50 6 L50 94", "M30 14 L30 86"],
    triangle: ["M50 6 L50 90", "M30 40 L80 84"],
    hexagon: ["M6 50 L94 50", "M20 30 L80 30"],
    star: ["M50 6 L50 96", "M8 60 L92 30"],
  };
  const l = lines[props.g] || lines.square;
  return (
    <svg width={props.size} height={props.size} viewBox="0 0 100 100" aria-hidden="true" style={{ overflow: "visible" }}>
      <GlyphSvg g={props.g} size={100} />
      <path d={props.ok ? l[0] : l[1]} stroke={INK} strokeWidth="4" strokeDasharray="7 5" fill="none" />
    </svg>
  );
}

function CoinSet(props: { names: string[] }) {
  return (
    <span style={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap", justifyContent: "center", maxWidth: 230 }}>
      {props.names.map((c, i) => (
        <MoneyPiece key={i} name={c} size={c === "dollar" ? 40 : 46} value={true} label={false} />
      ))}
    </span>
  );
}

/* "Level 21 of 50" with a progress bar (the words carry the meaning; the bar just shows it). */
function LevelBar(props: { lv: number; max: number; theme: GrokTheme }) {
  const pct = Math.max(2, Math.round((props.lv / props.max) * 100));
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: props.theme.text.secondary }}>{"Level " + props.lv + " of " + props.max}</div>
      <div
        role="progressbar"
        aria-label={"Level " + props.lv + " of " + props.max}
        aria-valuemin={1}
        aria-valuemax={props.max}
        aria-valuenow={props.lv}
        style={{ height: 10, borderRadius: 999, border: "2px solid " + props.theme.text.primary, background: props.theme.bg.elevated, overflow: "hidden", marginTop: 3 }}
      >
        <div style={{ width: pct + "%", height: "100%", background: props.theme.text.primary }} />
      </div>
    </div>
  );
}

function pill(theme: GrokTheme, active: boolean): CSSProperties {
  return {
    padding: "10px 16px",
    borderRadius: theme.radius.full,
    border: (active ? "3px solid " + theme.text.primary : "1px solid " + theme.border.default),
    background: active ? theme.fill.primary : theme.fill.secondary,
    color: active ? theme.text.onPrimary : theme.text.primary,
    fontSize: 16,
    fontWeight: theme.weight.semibold,
    cursor: "pointer",
    fontFamily: theme.font.family,
  };
}

/* The 🔊 button when an automatic line never started: thick border plus a text label (not color alone), and it pulses. */
function replayPulseStyle(theme: GrokTheme): CSSProperties {
  return { ...pill(theme, true), border: "4px solid " + theme.text.primary };
}

export default function App() {
  const theme = useGrokTheme();
  const [save, setSave] = useState<Save>(() => loadSave());
  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState<Mode>("add");
  const [q, setQ] = useState<Q>(() => makeQ("add", 1, 0));
  const [streak, setStreak] = useState<number>(0);
  const [misses, setMisses] = useState<number>(0);
  const [missedQ, setMissedQ] = useState<boolean>(false);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [usingHelp, setUsingHelp] = useState<boolean>(false);
  const [doneSteps, setDoneSteps] = useState<string[]>([]);
  const [typed, setTyped] = useState<string>("");
  const [picked, setPicked] = useState<number | string | null>(null);
  const [feedback, setFeedback] = useState<string>("");
  const [hintLevel, setHintLevel] = useState<number>(0);
  const [locked, setLocked] = useState<boolean>(false);
  const [hop, setHop] = useState<boolean>(false);
  const [unlockNote, setUnlockNote] = useState<string>("");
  const [masteredNote, setMasteredNote] = useState<string>("");
  const [armed, setArmed] = useState<boolean>(false);
  const [speechStalled, setSpeechStalled] = useState<boolean>(false);
  const [celebrate, setCelebrate] = useState<{ title: string; sub: string; queen: boolean } | null>(null);
  const [holdPct, setHoldPct] = useState<number>(0);
  const [myCode, setMyCode] = useState<string>("");
  const [copied, setCopied] = useState<string>("");
  const [codeInput, setCodeInput] = useState<string>("");
  const [codeMsg, setCodeMsg] = useState<string>("");
  const [pending, setPending] = useState<Save | null>(null);
  const [dressTab, setDressTab] = useState<Friend>(() => loadSave().friend);
  const [wpCards, setWpCards] = useState<string[]>([]);
  const [wpIdx, setWpIdx] = useState<number>(0);
  const [wpChoices, setWpChoices] = useState<string[]>([]);
  const [wpWrong, setWpWrong] = useState<string[]>([]);
  const [wpSolved, setWpSolved] = useState<boolean>(false);
  const [wpRoundStars, setWpRoundStars] = useState<number>(0);
  const [wpSummary, setWpSummary] = useState<boolean>(false);
  const [wpFeedback, setWpFeedback] = useState<string>("");
  const [wpStreak, setWpStreak] = useState<number>(0);
  const [trPhase, setTrPhase] = useState<"pick" | "ask" | "result">("pick");
  const [trTopic, setTrTopic] = useState<number>(0);
  const [trCards, setTrCards] = useState<TriviaCard[]>([]);
  const [trIdx, setTrIdx] = useState<number>(0);
  const [trPicked, setTrPicked] = useState<number | null>(null);
  const [trLocked, setTrLocked] = useState<boolean>(false);
  const [trArmed, setTrArmed] = useState<boolean>(false);
  const [trMarks, setTrMarks] = useState<string[]>([]);
  const [trCorrect, setTrCorrect] = useState<number>(0);
  const [trGotStar, setTrGotStar] = useState<boolean>(false);
  const [trAvoid, setTrAvoid] = useState<{ [id: string]: string[] }>({});
  /* Plain mutable box (works like a ref) so rapid taps in the same moment see the latest state. */
  const [R] = useState(() => ({
    armed: false,
    busy: false,
    miss: false,
    armTimer: 0 as unknown as ReturnType<typeof setTimeout>,
    holdTimer: 0 as unknown as ReturnType<typeof setInterval>,
    wpArmed: false,
    wpBusy: false,
    wpMiss: false,
    wpToken: 0,
    cards: [] as string[],
    recent: [] as boolean[],
    missRun: 0,
    noteTimer: 0 as unknown as ReturnType<typeof setTimeout>,
    trScore: 0,
    trDone: false,
    sightSave: null as Save | null,
    sightToken: 0,
    sightSwipeX: null as number | null,
  }));
  const [sightWord, setSightWord] = useState<string>(sightDeck()[0] || SIGHT_WORDS[0]);
  const [sightDeckTick, setSightDeckTick] = useState<number>(0);
  const [sightAnim, setSightAnim] = useState<number>(0);
  const [sightToast, setSightToast] = useState<string>("");
  const [sightBanner, setSightBanner] = useState<string>("");
  const [sightAnswered, setSightAnswered] = useState<boolean>(false);
  const [sightHistory, setSightHistory] = useState<string[]>([]);
  const [sightHintUsed, setSightHintUsed] = useState<boolean>(false);
  const [sightPeekOpen, setSightPeekOpen] = useState<boolean>(false);
  const [sightSyncState, setSightSyncState] = useState<string>("signin");
  const [sightAuthOpen, setSightAuthOpen] = useState<boolean>(false);
  const [sightPromptOpen, setSightPromptOpen] = useState<boolean>(false);
  const [sightPass, setSightPass] = useState<string>("");
  const [sightAuthError, setSightAuthError] = useState<string>("");
  const sightDirtyRef = useState(() => ({ versions: {} as { [w: string]: number }, dirty: {} as { [w: string]: number } }))[0];
  const sightPushTimer = useState(() => ({ id: 0 as unknown as ReturnType<typeof setTimeout> }))[0];
  R.sightSave = save;
  const [levelNote, setLevelNote] = useState<string>("");
  const [levelMsg, setLevelMsg] = useState<string>("");
  const friendName = save.friend === "mermaid" ? MERMAID_NAME : "Capy";

  useEffect(() => {
    writeSave(save);
  }, [save]);

  useEffect(() => {
    applyCachedOrBaseSightWords();
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = window.setTimeout(() => {
      if (controller) controller.abort();
    }, SIGHT_FETCH_MS);
    fetch(SIGHT_WORDS_URL, controller ? { signal: controller.signal } : {})
      .then((res) => {
        if (!res.ok) throw new Error("bad response");
        return res.json();
      })
      .then((payload) => {
        if (!isSightPayload(payload)) throw new Error("invalid json");
        writeSightWordsCache(payload);
        setActiveSightWords(mergeDynamicSightWords(SIGHT_WORDS, payload));
        setSave((prev) => ({ ...prev, sight: normalizeSight(prev.sight) }));
        setSightDeckTick((n) => n + 1);
        setSightWord((current) => (sightDeck().indexOf(current) >= 0 ? current : sightDeck()[0] || SIGHT_WORDS[0]));
      })
      .catch(() => {
        applyCachedOrBaseSightWords();
        setSave((prev) => ({ ...prev, sight: normalizeSight(prev.sight) }));
        setSightDeckTick((n) => n + 1);
      })
      .then(() => {
        window.clearTimeout(timer);
      });
    return () => {
      window.clearTimeout(timer);
      if (controller) controller.abort();
    };
  }, []);

  useEffect(() => {
    const auth = readCapyAuth(storage());
    setSightSyncState(auth ? "offline" : "signin");
    if (!auth) return;
    pullCapyProgress();
  }, []);

  useEffect(() => {
    setHop(true);
    const t = setTimeout(() => setHop(false), 450);
    return () => clearTimeout(t);
  }, [q]);

  /* Answers stay off for a moment when a new question or step appears, so taps carried over
     from the last question can't count. */
  useEffect(() => {
    if (screen !== "play") return;
    disarm(650);
  }, [q, stepIdx, usingHelp, screen]);

  /* Shape Garden and Capy Measures lean on pictures, so each question is also read aloud when it appears. */
  useEffect(() => {
    if (screen !== "play" || NEW_MODES.indexOf(mode) < 0) return;
    const t = setTimeout(() => say(q.parts[0].speak, true), 450);
    return () => clearTimeout(t);
  }, [q, screen]);

  /* Trivia never speaks by itself. This only blocks a tap that lands as the answers appear. */
  useEffect(() => {
    if (screen !== "trivia" || trPhase !== "ask" || trLocked) return;
    setTrArmed(false);
    const t = setTimeout(() => setTrArmed(true), 450);
    return () => clearTimeout(t);
  }, [screen, trPhase, trIdx, trLocked]);

  /* Read-aloud on iPhone/iPad: unlock speech on the first tap, and learn when an automatic line never started
     (silent switch, volume, or a blocked voice) so the 🔊 button can pulse and say what to try. */
  useEffect(() => {
    speechUnlockWanted = screen !== "trivia";
  }, [screen]);

  useEffect(() => {
    if (screen !== "sight") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        skipSight(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        skipSight(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, sightWord, sightHistory]);

  useEffect(() => {
    stallListener = setSpeechStalled;
    const remove = installSpeechUnlock();
    return () => {
      remove();
      stallListener = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(R.armTimer);
      clearInterval(R.holdTimer);
    };
  }, []);

  function disarm(ms: number): void {
    R.armed = false;
    setArmed(false);
    clearTimeout(R.armTimer);
    R.armTimer = setTimeout(() => {
      R.armed = true;
      setArmed(true);
    }, ms);
  }

  const activeParts: Part[] = usingHelp && q.helpParts.length > 0 ? q.helpParts : q.parts;
  const part: Part = activeParts[Math.min(stepIdx, activeParts.length - 1)];
  const multi = activeParts.length > 1;

  function applyStars(prev: Save, add: number): Save {
    const stars = Math.min(65535, prev.stars + add);
    const earned = unlockedFor(stars);
    const unlocked = prev.unlocked.slice();
    const names: string[] = [];
    const fresh: string[] = [];
    for (let i = 0; i < earned.length; i++) {
      if (unlocked.indexOf(earned[i]) < 0) {
        unlocked.push(earned[i]);
        fresh.push(earned[i]);
        const r = findReward(earned[i]);
        if (r && earned[i] !== "none" && !(r.slot === "hair" && r.cost === 160) && earned[i] !== "mermaid") {
          names.push(r.slot === "hair" ? r.name + " hair" : r.name);
        }
      }
    }
    const out: Save = { ...prev, stars, unlocked: canonUnlocked(unlocked) };
    if (fresh.indexOf("mermaid") >= 0) {
      setUnlockNote("New friend! " + MERMAID_NAME + " the Mermaid wants to play. Tap her on the map, then pick her hair color in Dress Up.");
      setCelebrate({ title: "Meet " + MERMAID_NAME + " the Mermaid!", sub: "A new friend, plus 8 hair colors to try.", queen: false });
      say("Yay! You unlocked a new friend, " + MERMAID_NAME + " the Mermaid!");
    } else if (names.length > 0) {
      setUnlockNote("New Dress Up item! You unlocked the " + names.join(" and the ") + ". Tap Dress Up to try it on.");
    }
    if (fresh.indexOf("seahorse") >= 0) {
      out.seahorse = true;
      setCelebrate({ title: "Big prize! A seahorse pet!", sub: "Your seahorse swims beside " + MERMAID_NAME + ".", queen: false });
    }
    if (fresh.indexOf("ocean") >= 0) {
      out.ocean = true;
      setCelebrate({ title: "Big prize! The Ocean map!", sub: "The map is now under the sea.", queen: false });
    }
    if (fresh.indexOf("dolphin") >= 0) {
      out.dolphin = true;
      setCelebrate({ title: "Big prize! A dolphin friend!", sub: "A dolphin joins " + MERMAID_NAME + ".", queen: false });
    }
    if (fresh.indexOf("castle") >= 0) {
      out.castle = true;
      setCelebrate({ title: "Big prize! A coral castle!", sub: "Look for it on the map.", queen: false });
    }
    if (fresh.indexOf("m_queen") >= 0) {
      out.mhead = "m_queen";
      setCelebrate({ title: "You are the Mermaid Queen!", sub: "500 stars! You won the Mermaid Queen crown and the trophy.", queen: true });
      say("Wow! Five hundred stars! You are the Mermaid Queen!");
    }
    return out;
  }

  /* Path prizes: announced when a new level is reached in Shape Garden / Capy Measures. */
  function announcePrizes(list: PItem[]): void {
    const names = list.map((p) => p.name);
    const needM = list.some((p) => !isCapySlot(p.slot)) && save.unlocked.indexOf("mermaid") < 0;
    setUnlockNote(
      "New prize! You won the " + names.join(" and the ") + ". Tap Dress Up to try it on." +
        (needM ? " " + MERMAID_NAME + " will wear hers when she arrives." : ""),
    );
    setCelebrate({ title: "New prize: " + names.join(" + ") + "!", sub: "You reached " + prizeNeed(list[0]) + ". Look in Dress Up.", queen: false });
    say("New prize! You won the " + names.join(" and the ") + "!");
  }

  function resetQuestionState(): void {
    R.busy = false;
    R.miss = false;
    setTyped("");
    setPicked(null);
    setFeedback("");
    setHintLevel(0);
    setLocked(false);
    setMisses(0);
    setMissedQ(false);
    setStepIdx(0);
    setUsingHelp(false);
    setDoneSteps([]);
  }

  function startMode(m: Mode): void {
    const isNewM = NEW_MODES.indexOf(m) >= 0;
    const first = isNewM && save.tried.indexOf(m) < 0;
    let lv = save.levels[m];
    if (first && lv === 1) lv = headStart(save.levels);
    const startLv = lv;
    setMode(m);
    setSave((prev) => {
      const needTried = NEW_MODES.indexOf(m) >= 0 && prev.tried.indexOf(m) < 0;
      if (prev.last === m && !needTried && prev.levels[m] === startLv) return prev;
      const levels = { ...prev.levels, [m]: startLv };
      return {
        ...prev,
        last: m,
        tried: needTried ? MODES.filter((x) => x === m || prev.tried.indexOf(x) >= 0) : prev.tried,
        levels,
        unlocked: canonUnlocked(prev.unlocked.concat(gatedFor(levels))),
      };
    });
    setQ(makeQ(m, lv, 0));
    setStreak(0);
    R.recent = [];
    R.missRun = 0;
    clearTimeout(R.noteTimer);
    setLevelNote("");
    resetQuestionState();
    setScreen("play");
    setUnlockNote("");
    setMasteredNote(
      save.mastered.indexOf(m) >= 0
        ? "You mastered " + MODE_META[m].title + "! Try a new path to earn more stars."
        : "",
    );
    if (first && startLv > 1) {
      const got = PITEMS.filter((p) => p.path === m && p.level <= startLv);
      setCelebrate({
        title: "Head start: Level " + startLv + "!",
        sub:
          "You already know the first levels of " + MODE_META[m].title + "." +
          (got.length ? " You won: " + got.map((p) => p.name).join(", ") + ". Look in Dress Up!" : ""),
        queen: false,
      });
    }
  }

  function nextQuestion(lv: number, s: number): void {
    setQ(makeQ(mode, lv, s));
    resetQuestionState();
  }

  function finish(): void {
    setLocked(true);
    const firstTry = !R.miss && !missedQ;
    const alreadyMastered = save.mastered.indexOf(mode) >= 0;
    const isNew = NEW_MODES.indexOf(mode) >= 0;
    const top = isNew ? NEW_MAX : 6;
    let lv = save.levels[mode];
    let s = 0;
    if (firstTry) {
      s = streak + 1;
      R.missRun = 0;
      R.recent = R.recent.concat([true]).slice(-5);
      const praise = ["Yay! First try! ⭐", "Super job! ⭐", friendName + " is so proud! ⭐", "Brilliant! ⭐"][rand(0, 3)];
      setFeedback(alreadyMastered ? praise.replace(" ⭐", "") : praise);
      /* old paths: 3 first tries in a row. New paths: 3 in a row, or 4 of the last 5. */
      const quick = isNew && R.recent.length >= 5 && R.recent.filter((x) => x).length >= 4;
      const up = s % 3 === 0 || quick;
      const willMaster = !alreadyMastered && save.levels[mode] >= top && up;
      if (up && lv < top) lv = lv + 1;
      const newLv = lv;
      const leveled = newLv > save.levels[mode];
      if (isNew && up) {
        s = 0;
        R.recent = [];
      }
      setStreak(s);
      const freshPrizes = PITEMS.filter((p) => p.path === mode && p.level <= newLv && save.unlocked.indexOf(p.id) < 0);
      setSave((prev) => {
        const next = alreadyMastered ? prev : applyStars(prev, 1);
        const mastered =
          willMaster && next.mastered.indexOf(mode) < 0 ? MODES.filter((x) => x === mode || next.mastered.indexOf(x) >= 0) : next.mastered;
        const unlocked = canonUnlocked(next.unlocked.concat(freshPrizes.map((p) => p.id)));
        return { ...next, levels: { ...next.levels, [mode]: newLv }, mastered, unlocked };
      });
      if (leveled && isNew) {
        setLevelNote("🎉 Level up! Level " + newLv + " of " + top);
        clearTimeout(R.noteTimer);
        R.noteTimer = setTimeout(() => setLevelNote(""), 4500);
        say(praise.replace(" ⭐", "") + " Level up! Level " + newLv + ".");
      } else {
        say(praise.replace(" ⭐", ""));
      }
      if (freshPrizes.length > 0) announcePrizes(freshPrizes);
      if (alreadyMastered || willMaster) {
        setMasteredNote("You mastered " + MODE_META[mode].title + "! Try a new path to earn more stars.");
      }
    } else {
      setStreak(0);
      R.recent = R.recent.concat([false]).slice(-5);
      R.missRun += 1;
      /* gentle step-down (new paths only): 3 missed questions in a row drops one level, quietly. Stars and prizes stay. */
      if (isNew && R.missRun >= 3 && lv > 1) {
        lv = lv - 1;
        R.missRun = 0;
        R.recent = [];
        const downLv = lv;
        setSave((prev) => ({ ...prev, levels: { ...prev.levels, [mode]: downLv } }));
      }
      const msg = "You got it! Stars are for first tries, so the next one is your star chance.";
      setFeedback(msg);
      say("You got it! The next one is your star chance.");
    }
    const finalLv = lv;
    setTimeout(() => nextQuestion(finalLv, s), firstTry ? 1600 : 2600);
  }

  function judge(value: number | string): void {
    if (locked || R.busy || !R.armed) return;
    const ok =
      typeof part.answer === "number"
        ? typeof value === "number" && value === part.answer
        : String(value) === String(part.answer);
    setPicked(value);
    if (ok) {
      setMisses(0);
      if (part.done) setDoneSteps((d) => d.concat([part.done]));
      if (stepIdx < activeParts.length - 1) {
        R.armed = false;
        const nxt = activeParts[stepIdx + 1];
        setStepIdx(stepIdx + 1);
        setTyped("");
        setPicked(null);
        setHintLevel(0);
        setFeedback("Yes! " + (part.done ? part.done + "." : ""));
        say("Yes! " + nxt.speak);
        return;
      }
      R.busy = true;
      finish();
    } else {
      R.miss = true;
      disarm(900);
      const m = misses + 1;
      setMisses(m);
      setMissedQ(true);
      setStreak(0);
      const tip = m >= 2 ? part.hint2 : part.hint1;
      setHintLevel(m >= 2 ? 2 : 1);
      setFeedback("Almost! " + tip);
      say("Almost! " + tip);
    }
  }

  function submitTyped(): void {
    if (typed === "" || typed === "-") return;
    const n = parseInt(typed, 10);
    if (!isFinite(n)) return;
    judge(n);
  }

  function typeDigit(d: string): void {
    if (locked || !R.armed) return;
    setPicked(null);
    if (d === "back") {
      setTyped((t) => t.slice(0, -1));
      return;
    }
    setTyped((t) => (t.length >= 4 ? t : t + d));
  }

  function showHint(): void {
    const next = hintLevel >= 2 ? 2 : hintLevel + 1;
    setHintLevel(next);
    const tip = next >= 2 ? part.hint2 : part.hint1;
    setFeedback(tip);
    say(tip);
  }

  function startSplit(): void {
    if (locked || q.helpParts.length === 0) return;
    setUsingHelp(true);
    setStepIdx(0);
    setDoneSteps([]);
    setTyped("");
    setPicked(null);
    setHintLevel(0);
    setMisses(0);
    setFeedback("Let’s split it! Long boats first, then little capys.");
    say("Let's split it! " + q.helpParts[0].speak);
  }

  function wear(slot: Slot, id: string): void {
    if (save.unlocked.indexOf(id) < 0) return;
    setSave((prev) => {
      const nextVal = prev[slot] === id ? "none" : id;
      const out: Save = { ...prev };
      if (slot === "hat") out.hat = nextVal;
      else if (slot === "face") out.face = nextVal;
      else if (slot === "neck") out.neck = nextVal;
      else out.hold = nextVal;
      return out;
    });
  }

  function wearM(slot: "mhead" | "mneck" | "mtail" | "mhold", id: string): void {
    if (save.unlocked.indexOf(id) < 0) return;
    setSave((prev) => ({ ...prev, [slot]: prev[slot] === id ? "none" : id }));
  }

  function setHair(id: string): void {
    if (save.unlocked.indexOf(id) < 0) return;
    setSave((prev) => ({ ...prev, hair: id }));
    const it = findM(id);
    if (it) say(it.name + " hair!");
  }

  function toggleFlag(k: "seahorse" | "dolphin" | "ocean" | "castle"): void {
    if (save.unlocked.indexOf(k) < 0) return;
    setSave((prev) => ({ ...prev, [k]: !prev[k] }));
  }

  function pickFriend(f: Friend): void {
    if (f === "mermaid" && save.unlocked.indexOf("mermaid") < 0) return;
    setSave((prev) => ({ ...prev, friend: f }));
    setDressTab(f);
    say(f === "mermaid" ? "Hi! I'm " + MERMAID_NAME + "!" : "Hi! I'm Capy!");
  }

  /* ---------- Word Pond ---------- */

  function wpStartCard(cards: string[], idx: number): void {
    const w = cards[idx];
    setWpIdx(idx);
    setWpChoices(wordChoices(w, save.levels.word));
    setWpWrong([]);
    setWpSolved(false);
    setWpFeedback("Listen…");
    R.wpBusy = false;
    R.wpMiss = false;
    wpListen(w);
  }

  /* Choices stay off until the word has been spoken (or a fallback timeout passes). */
  function wpListen(w: string): void {
    R.wpArmed = false;
    setArmed(false);
    R.wpToken += 1;
    const tok = R.wpToken;
    sayThen("Find the word: " + w, () => {
      if (tok !== R.wpToken) return;
      R.wpArmed = true;
      setArmed(true);
      setWpFeedback("Tap the word you heard.");
    }, 3200);
  }

  function startWords(): void {
    const cards = pickWordRound(save, WORD_ROUND);
    R.cards = cards.slice();
    setWpCards(cards);
    setWpRoundStars(0);
    setWpSummary(false);
    setWpStreak(0);
    setUnlockNote("");
    setSave((prev) => (prev.last === "word" ? prev : { ...prev, last: "word" }));
    setScreen("words");
    wpStartCard(cards, 0);
  }

  function wpJudge(c: string): void {
    if (!R.wpArmed || R.wpBusy || wpSolved || wpSummary) return;
    const w = R.cards[wpIdx];
    if (c === w) {
      R.wpBusy = true;
      R.wpArmed = false;
      setWpSolved(true);
      const firstTry = !R.wpMiss;
      let s = 0;
      if (firstTry) {
        s = wpStreak + 1;
        setWpStreak(s);
        setWpRoundStars((n) => n + 1);
        const lvUp = s % 3 === 0 && save.levels.word < 6;
        setSave((prev) => {
          const next = applyStars(applyWordResult(prev, w, true), 1);
          return lvUp ? { ...next, levels: { ...next.levels, word: Math.min(6, next.levels.word + 1) } } : next;
        });
        setWpFeedback("Yes! That says “" + w + "” ⭐");
        say("Yes! " + w + "!");
      } else {
        setWpStreak(0);
        setSave((prev) => applyWordResult(prev, w, false));
        setWpFeedback("You found it! That says “" + w + "”. Next one is your star chance.");
        say("You found it! " + w + ".");
      }
      const nextIdx = wpIdx + 1;
      const cards = R.cards;
      R.wpToken += 1;
      const tok = R.wpToken;
      setTimeout(() => {
        if (tok !== R.wpToken) return;
        if (nextIdx >= cards.length) {
          setWpSummary(true);
          say("Great reading!");
        } else wpStartCard(cards, nextIdx);
      }, firstTry ? 1500 : 2300);
      return;
    }
    if (wpWrong.indexOf(c) >= 0) return;
    if (!R.wpMiss) {
      /* a missed word comes back again later in this round */
      const at = Math.min(wpIdx + 3, R.cards.length - 1);
      if (at > wpIdx + 1 && R.cards.slice(wpIdx + 1).indexOf(w) < 0 && R.cards[at - 1] !== w && R.cards[at + 1] !== w) {
        R.cards[at] = w;
        setWpCards(R.cards.slice());
      }
    }
    R.wpMiss = true;
    setWpStreak(0);
    setWpWrong((ws) => ws.concat([c]));
    setWpFeedback("That one says “" + c + "”. Listen again!");
    R.wpArmed = false;
    setArmed(false);
    R.wpToken += 1;
    const tok = R.wpToken;
    sayThen("That says " + c + ". Find the word: " + w, () => {
      if (tok !== R.wpToken) return;
      R.wpArmed = true;
      setArmed(true);
    }, 4200);
  }

  function leaveWords(): void {
    R.wpToken += 1;
    R.wpArmed = false;
    setScreen("home");
  }

  /* ---------- Grown-up gate + save code ---------- */

  function holdStart(): void {
    clearInterval(R.holdTimer);
    const t0 = Date.now();
    setHoldPct(1);
    R.holdTimer = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - t0) / 2000) * 100);
      setHoldPct(pct);
      if (pct >= 100) {
        clearInterval(R.holdTimer);
        setHoldPct(0);
        setMyCode("");
        setCodeInput("");
        setCodeMsg("");
        setPending(null);
        setCopied("");
        setScreen("grownup");
      }
    }, 50);
  }

  function holdEnd(): void {
    clearInterval(R.holdTimer);
    setHoldPct(0);
  }

  /* Grown-up level picker: never removes stars or prizes; moving a new path up also gives the prizes it passes. */
  function setPathLevel(p: Path, n: number): void {
    const lvN = clampLevelFor(p, n);
    setSave((prev) => {
      const levels = { ...prev.levels, [p]: lvN };
      const isNewP = p === "shape" || p === "measure";
      const tried = isNewP && prev.tried.indexOf(p as Mode) < 0 ? MODES.filter((x) => x === p || prev.tried.indexOf(x) >= 0) : prev.tried;
      return { ...prev, levels, tried, unlocked: canonUnlocked(prev.unlocked.concat(gatedFor(levels))) };
    });
    setLevelMsg(pathTitle(p) + " is now at Level " + lvN + " of " + maxLevel(p) + ".");
  }

  function makeCode(): void {
    setMyCode(encodeSave(save));
    setCopied("");
  }

  function copyCode(): void {
    const code = myCode;
    const fallback = (): void => {
      try {
        const ta = document.createElement("textarea");
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopied("Copied!");
      } catch (e) {
        setCopied("Couldn't copy automatically. Press and hold the code to select it.");
      }
    };
    try {
      const nav = navigator as unknown as { clipboard?: { writeText: (t: string) => Promise<void> } };
      if (nav.clipboard && nav.clipboard.writeText) {
        nav.clipboard.writeText(code).then(() => setCopied("Copied!"), fallback);
      } else fallback();
    } catch (e) {
      fallback();
    }
  }

  function checkCode(): void {
    const sv = decodeSave(codeInput);
    if (!sv) {
      setPending(null);
      setCodeMsg("That code doesn't look right. Check the letters and try again. Nothing was changed.");
      return;
    }
    setPending(sv);
    setCodeMsg("");
  }

  function confirmCode(): void {
    if (!pending) return;
    const sv = pending;
    /* Save codes stay version 4 and do not pack Sight Words. Keep this device's Sight Words progress. */
    setSave({ ...sv, sight: save.sight });
    setDressTab(sv.friend);
    setPending(null);
    setCodeInput("");
    setMyCode("");
    setCodeMsg("Loaded! " + codePreview(sv) + ".");
  }

  function openTrivia(): void {
    quiet();
    setTrPhase("pick");
    setTrPicked(null);
    setTrLocked(false);
    setTrGotStar(false);
    R.trDone = false;
    setSave((prev) => (prev.triviaTried && prev.last === "trivia" ? prev : { ...prev, triviaTried: true, last: "trivia" }));
    setScreen("trivia");
  }

  /* ---------- Sight Words ---------- */

  function currentSightSave(): Save {
    return R.sightSave || save;
  }

  function markCapyDirty(word: string): void {
    if (!word) return;
    sightDirtyRef.versions[word] = (sightDirtyRef.versions[word] || 0) + 1;
    sightDirtyRef.dirty[word] = sightDirtyRef.versions[word];
  }

  function capyAuthHeaders(): { [k: string]: string } {
    const headers: { [k: string]: string } = { "Content-Type": "application/json" };
    const auth = readCapyAuth(storage());
    if (auth && auth.token) headers.Authorization = "Bearer " + auth.token;
    return headers;
  }

  function fetchCapyTimeout(url: string, options: RequestInit, ms: number): Promise<Response> {
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = window.setTimeout(() => {
      if (ctrl) ctrl.abort();
    }, ms);
    const opts = ctrl ? { ...options, signal: ctrl.signal } : options;
    return fetch(url, opts).then((res) => {
      window.clearTimeout(timer);
      return res;
    }, (err) => {
      window.clearTimeout(timer);
      throw err;
    });
  }

  function handleCapyAuthFailure(): void {
    writeCapyAuth(null);
    setSightSyncState("signin");
  }

  async function pullCapyProgress(): Promise<void> {
    const auth = readCapyAuth(storage());
    if (!auth) {
      setSightSyncState("signin");
      return;
    }
    try {
      const res = await fetchCapyTimeout(SIGHT_API_BASE + "/api/capy/progress", { method: "GET", headers: capyAuthHeaders() }, 3000);
      if (res.status === 401) {
        handleCapyAuthFailure();
        return;
      }
      if (!res.ok) throw new Error("progress");
      const data = await res.json();
      const current = currentSightSave();
      const mergedSight = mergeRemoteSight(current.sight, data);
      let stars = current.stars;
      if (data && data.state && typeof data.state.stars === "number") stars = Math.max(stars, Math.floor(data.state.stars));
      const next = { ...current, sight: mergedSight, stars };
      R.sightSave = next;
      setSave(next);
      setSightSyncState("synced");
    } catch (e) {
      setSightSyncState(readCapyAuth(storage()) ? "offline" : "signin");
    }
  }

  async function pushCapyProgress(full: boolean): Promise<void> {
    const auth = readCapyAuth(storage());
    if (!auth) return;
    const current = currentSightSave();
    const sight = normalizeSight(current.sight);
    const keys = full ? Object.keys(sight.words) : Object.keys(sightDirtyRef.dirty);
    const items = [];
    const sentKeys: string[] = [];
    const sentVersions: { [w: string]: number } = {};
    for (let i = 0; i < keys.length; i++) {
      const word = keys[i];
      if (!sight.words[word]) continue;
      const rec = sightWordRec(sight, word);
      sentKeys.push(word);
      sentVersions[word] = sightDirtyRef.versions[word] || 0;
      items.push({
        word,
        box: rec.box,
        correct_days: rec.correct_days,
        reset_days: rec.reset_days,
        demoted_on: rec.demoted_on,
        removed_days: rec.removed_days,
        got_it_count: rec.got_it_count,
        try_again_count: rec.try_again_count,
        hint_count: rec.hint_count,
        last_seen_at: rec.last_seen_at,
      });
    }
    if (!items.length && !full) {
      setSightSyncState("synced");
      return;
    }
    if (!items.length && full && current.stars === 0 && sight.unlockedCount <= SIGHT_START) {
      setSightSyncState("synced");
      return;
    }
    const statePayload = { unlocked_count: sight.unlockedCount, stars: current.stars };
    try {
      if (!items.length) {
        const res = await fetchCapyTimeout(SIGHT_API_BASE + "/api/capy/progress", {
          method: "POST",
          headers: capyAuthHeaders(),
          body: JSON.stringify({ items, state: statePayload }),
        }, 10000);
        if (res.status === 401) {
          handleCapyAuthFailure();
          return;
        }
        if (!res.ok) throw new Error("push");
        setSightSyncState("synced");
        return;
      }
      for (let start = 0; start < items.length; start += SIGHT_SYNC_CHUNK) {
        const chunkItems = items.slice(start, start + SIGHT_SYNC_CHUNK);
        const chunkKeys = sentKeys.slice(start, start + SIGHT_SYNC_CHUNK);
        const res = await fetchCapyTimeout(SIGHT_API_BASE + "/api/capy/progress", {
          method: "POST",
          headers: capyAuthHeaders(),
          body: JSON.stringify({ items: chunkItems, state: statePayload }),
        }, 10000);
        if (res.status === 401) {
          handleCapyAuthFailure();
          return;
        }
        if (!res.ok) throw new Error("push");
        for (let i = 0; i < chunkKeys.length; i++) {
          const word = chunkKeys[i];
          if ((sightDirtyRef.versions[word] || 0) === sentVersions[word]) delete sightDirtyRef.dirty[word];
        }
      }
      setSightSyncState("synced");
    } catch (e) {
      setSightSyncState("offline");
    }
  }

  function queueCapyPush(): void {
    if (!readCapyAuth(storage())) {
      setSightSyncState("signin");
      return;
    }
    window.clearTimeout(sightPushTimer.id);
    sightPushTimer.id = window.setTimeout(() => {
      pushCapyProgress(false);
    }, 500);
  }

  async function submitCapySignIn(): Promise<void> {
    const passphrase = sightPass;
    setSightPass("");
    setSightAuthError("");
    try {
      const res = await fetchCapyTimeout(SIGHT_API_BASE + "/api/capy/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase }),
      }, 5000);
      if (!res.ok) throw new Error("auth");
      const data = await res.json() as { token?: string; role?: string; expiresAt?: string };
      if (!data.token) throw new Error("auth");
      writeCapyAuth({ token: data.token, expiresAt: data.expiresAt || "", role: data.role || "" });
      setSightAuthOpen(false);
      setSightPromptOpen(false);
      const sight = normalizeSight(currentSightSave().sight);
      const words = Object.keys(sight.words);
      for (let i = 0; i < words.length; i++) markCapyDirty(words[i]);
      await pullCapyProgress();
      await pushCapyProgress(true);
    } catch (e) {
      setSightAuthError("Could not sign in. Check the passphrase and try again.");
      setSightSyncState(readCapyAuth(storage()) ? sightSyncState : "signin");
    }
  }

  function resetSightHint(): void {
    const fresh = freshSightHint();
    setSightHintUsed(fresh.hintUsed);
    setSightPeekOpen(fresh.peekOpen);
  }

  function showSightWord(word: string, _speakWord: boolean, pushHistory: boolean): void {
    const current = currentSightSave();
    const sight = markSightShown(current.sight, word);
    const nextSave = { ...current, sight };
    R.sightSave = nextSave;
    setSave(nextSave);
    if (pushHistory) setSightHistory((h) => h.concat([sightWord]).slice(-20));
    setSightWord(word);
    setSightAnim((k) => k + 1);
    setSightAnswered(false);
    resetSightHint();
    playSightChime();
  }

  function startSight(): void {
    quiet();
    R.wpToken += 1;
    R.sightToken += 1;
    setUnlockNote("");
    setSightToast("");
    setSightBanner("");
    setSightHistory([]);
    resetSightHint();
    setScreen("sight");
    const word = pickSightWord(currentSightSave().sight);
    showSightWord(word, false, false);
    try {
      const s = storage();
      const auth = readCapyAuth(s);
      if (!auth && s && s.getItem(SIGHT_PROMPT_KEY) !== "dismissed") setSightPromptOpen(true);
    } catch (e) {
      /* storage unavailable */
    }
  }

  function useSightHint(): void {
    const hinted = markSightHintUsed();
    setSightHintUsed(hinted.hintUsed);
    setSightPeekOpen(hinted.peekOpen);
    const current = currentSightSave();
    const next = { ...current, sight: markSightHintCount(current.sight, sightWord) };
    R.sightSave = next;
    setSave(next);
    markCapyDirty(sightWord);
    setSightAnim((k) => k + 1);
    playSightChime();
    say(sightWord);
  }

  function hearSightWord(): void {
    useSightHint();
  }

  function peekSightWord(): void {
    useSightHint();
  }

  function skipSight(dir: number): void {
    if (dir < 0) {
      if (!sightHistory.length) return;
      const prev = sightHistory[sightHistory.length - 1];
      setSightHistory((h) => h.slice(0, -1));
      showSightWord(prev, false, false);
      return;
    }
    const word = pickSightWord(currentSightSave().sight);
    showSightWord(word, false, true);
  }

  function sightGotIt(): void {
    if (sightAnswered) return;
    setSightAnswered(true);
    const current = currentSightSave();
    const got = applySightGotIt(current.sight, sightWord, sightHintUsed);
    const withSight = { ...current, sight: got.sight };
    const next = got.stars > 0 ? applyStars(withSight, got.stars) : withSight;
    R.sightSave = next;
    setSave(next);
    markCapyDirty(sightWord);
    queueCapyPush();
    setSightToast(got.note);
    setSightBanner(got.newWord ? "New word unlocked: " + got.newWord : got.masteredNow ? "Mastered " + sightWord + "!" : "");
    setSightAnim((k) => k + 1);
    playSightChime();
    say(got.speak);
    const upcoming = pickSightWord(next.sight);
    const token = R.sightToken;
    window.setTimeout(() => {
      if (token !== R.sightToken) return;
      showSightWord(upcoming, false, true);
    }, 900);
  }

  function sightTryAgain(): void {
    if (sightAnswered) return;
    setSightAnswered(true);
    const current = currentSightSave();
    const miss = applySightTryAgain(current.sight, sightWord, sightHintUsed);
    const next = { ...current, sight: miss.sight };
    R.sightSave = next;
    setSave(next);
    markCapyDirty(sightWord);
    queueCapyPush();
    setSightToast(miss.demoted ? "✗ Needs review · 2/3 days. Listen: " + sightWord : "✗ Try again. Listen: " + sightWord);
    setSightBanner("");
    setSightAnim((k) => k + 1);
    playSightChime();
    say(sightWord);
    const upcoming = pickSightWord(next.sight);
    const token = R.sightToken;
    window.setTimeout(() => {
      if (token !== R.sightToken) return;
      showSightWord(upcoming, false, true);
    }, 1100);
  }

  function startTriviaRound(topicIndex: number): void {
    const topic = TRIVIA_TOPICS[topicIndex];
    if (!topic) return;
    const avoid = trAvoid[topic.id] || [];
    const cards = triviaCards(topic, avoid);
    const used: string[] = [];
    for (let i = 0; i < cards.length; i++) used.push(cards[i].prompt);
    setTrAvoid((prev) => ({ ...prev, [topic.id]: used }));
    setTrTopic(topicIndex);
    setTrCards(cards);
    setTrIdx(0);
    setTrPicked(null);
    setTrLocked(false);
    setTrArmed(false);
    const marks: string[] = [];
    for (let i = 0; i < cards.length; i++) marks.push("");
    setTrMarks(marks);
    setTrCorrect(0);
    R.trScore = 0;
    R.trDone = false;
    setTrGotStar(false);
    setTrPhase("ask");
    quiet();
  }

  function surpriseTrivia(): void {
    let i = rand(0, TRIVIA_TOPICS.length - 1);
    if (TRIVIA_TOPICS.length > 1 && trPhase !== "pick" && i === trTopic) i = (i + 1) % TRIVIA_TOPICS.length;
    startTriviaRound(i);
  }

  function answerTrivia(i: number): void {
    if (trPhase !== "ask" || trLocked || !trArmed) return;
    const card = trCards[trIdx];
    if (!card) return;
    const right = i === card.correct;
    if (right) {
      R.trScore += 1;
      setTrCorrect(R.trScore);
    }
    setTrMarks((m) => {
      const next = m.slice();
      next[trIdx] = right ? "yes" : "no";
      return next;
    });
    setTrPicked(i);
    setTrLocked(true);
  }

  function triviaNext(): void {
    if (!trLocked || trPhase !== "ask") return;
    quiet();
    if (trIdx + 1 < trCards.length) {
      setTrIdx(trIdx + 1);
      setTrPicked(null);
      setTrLocked(false);
      return;
    }
    if (R.trDone) return;
    R.trDone = true;
    const need = triviaStarNeed(trCards.length);
    const pass = R.trScore >= need;
    const willStar = pass && !save.triviaMastered;
    if (willStar) {
      setSave((prev) => {
        if (prev.triviaMastered) return prev;
        const top = TRIVIA_TOPICS.length;
        const lv = prev.levels.trivia;
        const nextSave = applyStars(prev, 1);
        const nowMastered = lv >= top;
        const newLv = nowMastered ? lv : lv + 1;
        return { ...nextSave, triviaMastered: nowMastered, levels: { ...nextSave.levels, trivia: newLv } };
      });
    }
    setTrGotStar(willStar);
    setTrPhase("result");
  }

  const wornNames: string[] = [];
  for (let i = 0; i < SLOTS.length; i++) {
    const id = save[SLOTS[i]];
    if (id !== "none" && itemName(id)) wornNames.push(itemName(id));
  }

  const card: CSSProperties = {
    background: theme.bg.elevated,
    border: "1px solid " + theme.border.subtle,
    borderRadius: theme.radius.xl,
    padding: 16,
    cursor: "pointer",
    textAlign: "left",
    fontFamily: theme.font.family,
    color: theme.text.primary,
  };

  const keyBtn = (wide?: boolean): CSSProperties => ({
    width: wide ? 116 : 72,
    height: 56,
    borderRadius: theme.radius.lg,
    border: "2px solid " + theme.border.default,
    background: theme.bg.elevated,
    color: theme.text.primary,
    fontSize: 22,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: theme.font.family,
  });

  const hearBtn: CSSProperties = {
    width: 64,
    minWidth: 64,
    minHeight: 64,
    flexShrink: 0,
    borderRadius: 18,
    border: "3px solid " + theme.border.strong,
    background: theme.fill.secondary,
    color: theme.text.primary,
    fontSize: 28,
    cursor: "pointer",
    fontFamily: theme.font.family,
  };

  const showVisuals = q.visuals.length > 0 && (usingHelp || hintLevel >= q.reveal);
  const canSplit = q.helpParts.length > 0 && !usingHelp && !locked;

  const hasMermaid = save.unlocked.indexOf("mermaid") >= 0;
  const oceanOn = save.ocean && save.unlocked.indexOf("ocean") >= 0 && screen === "home";
  const prize = nextPrize(save.stars);
  const mWorn: string[] = [];
  for (let i = 0; i < MSLOTS.length; i++) {
    const id = save[MSLOTS[i]];
    const it = findM(id);
    if (id !== "none" && it) mWorn.push(it.name);
  }
  const headerWorn = save.friend === "mermaid" ? mWorn : wornNames;
  const hairName = findM(save.hair) ? (findM(save.hair) as MItem).name : "Pink";
  const queen = save.unlocked.indexOf("m_queen") >= 0;
  const wordFont = "Andika, 'Andika New Basic', 'Chalkboard SE', 'Comic Sans MS', 'Arial Rounded MT Bold', ui-rounded, sans-serif";
  const sectionTitle: CSSProperties = { fontSize: 20, fontWeight: 700, margin: "18px 0 8px" };
  const lockedCard = (open: boolean, on: boolean): CSSProperties => ({
    ...card,
    cursor: open ? "pointer" : "default",
    opacity: open ? 1 : 0.55,
    border: on ? "4px solid " + theme.text.primary : "1px solid " + theme.border.subtle,
    textAlign: "center",
  });
  const groups: { [k: string]: string[] } = { solid: [], learning: [], shaky: [], new: [] };
  for (let i = 0; i < WORD_LIST.length; i++) groups[wordGroup(save, WORD_LIST[i])].push(WORD_LIST[i]);
  const wordLine = (w: string): string => {
    const st = save.words[w];
    return st ? w + " (" + st.c + (st.c >= 15 ? "+" : "") + " right, " + st.m + (st.m >= 15 ? "+" : "") + " missed)" : w;
  };

  return (
    <div
      style={{
        fontFamily: theme.font.family,
        color: theme.text.primary,
        background: oceanOn ? "linear-gradient(180deg, #E0F5FC 0%, #B9E4F4 60%, #9FD8EE 100%)" : theme.bg.base,
        borderRadius: oceanOn ? 24 : 0,
        padding: 20,
        maxWidth: screen === "sight" ? 920 : 800,
        margin: "0 auto",
        minHeight: screen === "sight" ? "100dvh" : undefined,
        boxSizing: "border-box",
      }}
    >
      <style>{"@keyframes capyPulse { 0% { transform: scale(1); } 50% { transform: scale(1.14); } 100% { transform: scale(1); } } .capy-pulse { animation: capyPulse 1.1s ease-in-out infinite; } @keyframes capySightPop { 0% { transform: scale(0.86) rotate(-2deg); } 55% { transform: scale(1.06) rotate(1deg); } 100% { transform: scale(1) rotate(0deg); } } @keyframes capySightSpark { 0% { transform: translateY(8px) scale(0.4); opacity: 0; } 40% { opacity: 1; } 100% { transform: translateY(-18px) scale(1); opacity: 0; } } .capy-sight-pop { animation: capySightPop 420ms ease-out both; } .capy-sight-spark { animation: capySightSpark 700ms ease-out both; } @media (max-height: 560px) { .capy-sight-pop { min-height: 132px !important; padding: 8px !important; } } @media (prefers-reduced-motion: reduce) { .capy-pulse, .capy-sight-pop, .capy-sight-spark { animation: none; } }"}</style>
      {speechStalled && (screen === "play" || screen === "words" || screen === "sight") ? (
        <div role="status" style={{ margin: "0 0 10px", padding: "8px 12px", borderRadius: theme.radius.lg, border: "2px dashed " + theme.text.primary, fontSize: 14, lineHeight: "20px" }}>
          🔊 No sound yet? Tap the speaker button. Also check that the ring/silent switch is on ring and the volume is up.
        </div>
      ) : null}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {save.friend === "mermaid" && hasMermaid ? (
            <Mermaid
              hair={save.hair}
              head={save.mhead}
              neck={save.mneck}
              tail={save.mtail}
              hold={save.mhold}
              size={screen === "home" ? 100 : 70}
              hop={hop && screen !== "dress"}
              seahorse={save.seahorse && screen === "home"}
              dolphin={save.dolphin && screen === "home"}
            />
          ) : (
            <Capy
              hat={save.hat}
              face={save.face}
              neck={save.neck}
              hold={save.hold}
              size={screen === "home" ? 92 : 64}
              hop={hop && screen !== "dress"}
            />
          )}
          <div>
            <div style={{ fontSize: 26, fontWeight: 700, lineHeight: "30px" }}>Capy’s Learning Adventure</div>
            {screen === "home" ? (
              <div style={{ fontSize: 15, color: theme.text.secondary }}>Math and reading games for little learners</div>
            ) : null}
            <div style={{ fontSize: 15, color: theme.text.secondary }}>
              {"⭐ " + save.stars}
              {screen === "play" ? "   Level " + save.levels[mode] : ""}
              {screen === "words" ? "   Level " + save.levels.word : ""}
              {screen === "trivia" && trPhase === "ask" ? "   Question " + (trIdx + 1) + " of " + trCards.length : ""}
              {screen === "trivia" && trPhase !== "ask" ? "   Trivia" : ""}
              {screen === "sight" ? "   Sight Words" : ""}
              {headerWorn.length > 0 ? "   ·  " + headerWorn.join(", ") : ""}
            </div>
          </div>
          {queen && screen === "home" ? <Trophy size={48} /> : null}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {screen !== "home" ? (
            <button
              style={pill(theme, false)}
              onClick={() => {
                quiet();
                R.wpToken += 1;
                R.wpArmed = false;
                R.sightToken += 1;
                setScreen("home");
              }}
            >
              Map
            </button>
          ) : null}
          <button
            style={pill(theme, screen === "dress")}
            onClick={() => {
              quiet();
              R.wpToken += 1;
              setDressTab(save.friend);
              setScreen("dress");
            }}
          >
            Dress Up
          </button>
          <button
            type="button"
            data-sync-state={sightSyncState}
            aria-label={sightSyncState === "synced" ? "Synced" : sightSyncState === "offline" ? "Offline / Saved on this device" : "Sign in to sync"}
            onClick={() => {
              setSightAuthOpen(true);
              setSightPass("");
              setSightAuthError("");
            }}
            style={{
              ...pill(theme, false),
              border: sightSyncState === "synced" ? "3px solid " + theme.text.primary : sightSyncState === "offline" ? "3px dashed " + theme.text.primary : "3px dotted " + theme.text.primary,
            }}
          >
            {sightSyncState === "synced" ? "✓ Synced" : sightSyncState === "offline" ? "☁ Offline / Saved on this device" : "☺ Sign in to sync"}
          </button>
        </div>
      </div>

      {unlockNote ? (
        <div
          style={{
            marginTop: 14,
            padding: "10px 14px",
            borderRadius: theme.radius.lg,
            background: theme.fill.successSubtle,
            color: theme.text.successDeep,
            fontWeight: 600,
          }}
        >
          {"🎁 " + unlockNote}
        </div>
      ) : null}

      {celebrate ? (
        <div
          role="dialog"
          aria-label="Celebration"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 50,
            padding: 20,
          }}
        >
          <div
            style={{
              background: theme.bg.elevated,
              borderRadius: 28,
              padding: "24px 28px",
              maxWidth: 440,
              textAlign: "center",
              border: "4px solid " + theme.text.primary,
            }}
          >
            <div style={{ fontSize: 40 }}>{celebrate.queen ? "🎉👑🏆🎉" : "🎉⭐🎉"}</div>
            {celebrate.queen ? (
              <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", gap: 8, margin: "8px 0" }}>
                <Mermaid hair={save.hair} head="m_queen" neck={save.mneck} tail={save.mtail} hold={save.mhold} size={130} />
                <Trophy size={70} />
              </div>
            ) : hasMermaid ? (
              <div style={{ display: "flex", justifyContent: "center", margin: "8px 0" }}>
                <Mermaid
                  hair={save.hair}
                  head={save.mhead}
                  neck={save.mneck}
                  tail={save.mtail}
                  hold={save.mhold}
                  size={110}
                  seahorse={save.seahorse}
                  dolphin={save.dolphin}
                />
                {save.castle ? <CoralCastle size={80} /> : null}
              </div>
            ) : null}
            <div style={{ fontSize: 26, fontWeight: 700, margin: "6px 0" }}>{celebrate.title}</div>
            <div style={{ fontSize: 17, color: theme.text.secondary, marginBottom: 14 }}>{celebrate.sub}</div>
            <button style={{ ...pill(theme, true), fontSize: 20, padding: "12px 28px" }} onClick={() => setCelebrate(null)}>
              Yay!
            </button>
          </div>
        </div>
      ) : null}

      {screen === "home" ? (
        <div>
          <p style={{ fontSize: 18, lineHeight: "26px", margin: "16px 0 12px" }}>
            {"Go on a learning adventure with " + friendName + "! Pick a path, earn stars, and dress up your friends."}
          </p>

          <div
            aria-label="Next prize"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: "10px 16px",
              marginBottom: 12,
              borderRadius: theme.radius.xl,
              border: "2px dashed " + theme.border.strong,
              background: theme.bg.elevated,
            }}
          >
            {prize ? (
              <div style={{ filter: "brightness(0)", opacity: 0.35, display: "flex", alignItems: "center", minWidth: 70, justifyContent: "center" }}>
                <PrizeArt id={prize.id} size={64} />
              </div>
            ) : (
              <Trophy size={56} />
            )}
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: theme.text.secondary }}>{prize ? "🎁 Next prize" : "👑 Every prize won!"}</div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>
                {prize ? (prize.cost - save.stars) + " more star" + (prize.cost - save.stars === 1 ? "" : "s") + "!" : "You are the Mermaid Queen!"}
              </div>
              <div style={{ fontSize: 13, color: theme.text.tertiary }}>
                {prize ? "Mystery prize at ⭐ " + prize.cost : "Keep playing to grow your star count."}
              </div>
            </div>
            {save.castle && save.unlocked.indexOf("castle") >= 0 ? (
              <div style={{ marginLeft: "auto" }}>
                <CoralCastle size={64} />
              </div>
            ) : null}
          </div>

          {NEW_MODES.some((m) => save.tried.indexOf(m) < 0) ? (
            <div
              aria-label="New paths and prizes"
              style={{
                padding: "12px 16px",
                marginBottom: 12,
                borderRadius: theme.radius.xl,
                border: "3px solid " + theme.text.primary,
                background: theme.fill.accentSubtle,
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 700 }}>{"🆕 New paths to explore!"}</div>
              <div style={{ fontSize: 15, margin: "4px 0 10px", lineHeight: "22px" }}>
                {"🌱 Shape Garden and 📏 Capy Measures are here, with 50 small levels each and a new Dress Up prize every 5 levels."
                  + (save.triviaTried ? "" : " " + TRIVIA_META.emoji + " " + TRIVIA_META.title + " is here too. " + triviaBlurb())}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {NEW_MODES.map((m) => (
                  <button key={m} style={pill(theme, true)} onClick={() => startMode(m)}>
                    {MODE_META[m].emoji + " Play " + MODE_META[m].title}
                  </button>
                ))}
                {!save.triviaTried ? (
                  <button data-quiet="1" style={pill(theme, true)} onClick={openTrivia}>
                    {TRIVIA_META.emoji + " Play " + TRIVIA_META.title}
                  </button>
                ) : null}
              </div>
            </div>
          ) : !save.triviaTried ? (
            <div
              aria-label="New trivia path"
              style={{
                padding: "12px 16px",
                marginBottom: 12,
                borderRadius: theme.radius.xl,
                border: "3px solid " + theme.text.primary,
                background: theme.fill.accentSubtle,
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 700 }}>{"🆕 " + TRIVIA_META.title}</div>
              <div style={{ fontSize: 15, margin: "4px 0 10px", lineHeight: "22px" }}>{triviaBlurb()}</div>
              <button data-quiet="1" style={pill(theme, true)} onClick={openTrivia}>
                {TRIVIA_META.emoji + " Play " + TRIVIA_META.title}
              </button>
            </div>
          ) : null}

          <div style={{ fontSize: 15, fontWeight: 700, margin: "4px 0 6px" }}>Play with</div>
          <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
            <button
              onClick={() => pickFriend("capy")}
              aria-pressed={save.friend === "capy"}
              aria-label="Play with Capy"
              style={{ ...lockedCard(true, save.friend === "capy"), display: "flex", alignItems: "center", gap: 8, padding: "8px 14px" }}
            >
              <Capy hat={save.hat} face={save.face} neck={save.neck} hold={save.hold} size={52} />
              <div style={{ textAlign: "left" }}>
                <div style={{ fontWeight: 700 }}>Capy</div>
                <div style={{ fontSize: 12, color: theme.text.secondary }}>{save.friend === "capy" ? "✓ Playing" : "Tap to play"}</div>
              </div>
            </button>
            <button
              onClick={() => pickFriend("mermaid")}
              disabled={!hasMermaid}
              aria-pressed={save.friend === "mermaid"}
              aria-label={"Play with " + MERMAID_NAME}
              style={{ ...lockedCard(hasMermaid, save.friend === "mermaid"), display: "flex", alignItems: "center", gap: 8, padding: "8px 14px" }}
            >
              <div style={hasMermaid ? {} : { filter: "brightness(0)", opacity: 0.35 }}>
                <Mermaid hair={save.hair} head={save.mhead} neck={save.mneck} tail={save.mtail} hold={save.mhold} size={60} />
              </div>
              <div style={{ textAlign: "left" }}>
                <div style={{ fontWeight: 700 }}>{hasMermaid ? MERMAID_NAME + " the Mermaid" : "Secret friend"}</div>
                <div style={{ fontSize: 12, color: theme.text.secondary }}>
                  {hasMermaid ? (save.friend === "mermaid" ? "✓ Playing" : "Tap to play") : "🔒 160 stars to unlock"}
                </div>
              </div>
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: 12,
            }}
          >
            <button key="word" style={{ ...card, border: "2px solid " + theme.border.strong }} onClick={startWords}>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{WORD_META.emoji + "  " + WORD_META.title}</div>
              <div style={{ fontSize: 14, color: theme.text.secondary, marginTop: 6 }}>{WORD_META.blurb}</div>
              <LevelBar lv={save.levels.word} max={6} theme={theme} />
            </button>
            <button
              key="sight"
              data-path="sight"
              aria-label="Sight Words"
              style={{ ...card, border: "3px solid " + theme.text.primary, minHeight: 120 }}
              onClick={startSight}
            >
              <div style={{ fontSize: 22, fontWeight: 700 }}>{SIGHT_META.emoji + "  " + SIGHT_META.title}</div>
              <div style={{ fontSize: 14, color: theme.text.secondary, marginTop: 6 }}>{SIGHT_META.blurb}</div>
              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 8 }}>
                {"🔓 Unlocked: " + save.sight.unlockedCount + " / " + sightDeck().length + "  ·  ★ Mastered: " + save.sight.mastered.length + " / " + sightDeck().length}
              </div>
              {save.sight.gotTotal === 0 ? <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>{"🆕 New path!"}</div> : null}
            </button>
            {MODES.map((m) => (
              <button key={m} style={card} onClick={() => startMode(m)}>
                <div style={{ fontSize: 22, fontWeight: 700 }}>
                  {MODE_META[m].emoji + "  " + MODE_META[m].title}
                </div>
                <div style={{ fontSize: 14, color: theme.text.secondary, marginTop: 6 }}>{MODE_META[m].blurb}</div>
                {save.mastered.indexOf(m) >= 0 ? (
                  <div style={{ fontSize: 13, color: theme.text.tertiary, marginTop: 8 }}>⭐ Mastered</div>
                ) : (
                  <LevelBar lv={save.levels[m]} max={maxLevel(m)} theme={theme} />
                )}
                {NEW_MODES.indexOf(m) >= 0 && save.tried.indexOf(m) < 0 ? (
                  <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>{"🆕 New path!"}</div>
                ) : null}
              </button>
            ))}
            <button data-path="trivia" data-quiet="1" style={card} onClick={openTrivia}>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{TRIVIA_META.emoji + "  " + TRIVIA_META.title}</div>
              <div style={{ fontSize: 14, color: theme.text.secondary, marginTop: 6 }}>{triviaBlurb()}</div>
              {save.triviaMastered ? (
                <div style={{ fontSize: 13, color: theme.text.tertiary, marginTop: 8 }}>{"⭐ Mastered"}</div>
              ) : (
                <LevelBar lv={save.levels.trivia} max={TRIVIA_TOPICS.length} theme={theme} />
              )}
              {!save.triviaTried ? <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>{"🆕 New path!"}</div> : null}
            </button>
          </div>
          <div style={sectionTitle}>{"🎁 Path prizes"}</div>
          {NEW_MODES.map((pm) => {
            const list = PITEMS.filter((p) => p.path === pm).sort((a, b) => a.level - b.level);
            const won = list.filter((p) => save.unlocked.indexOf(p.id) >= 0);
            const nextP = list.filter((p) => save.unlocked.indexOf(p.id) < 0)[0];
            const show = won.concat(nextP ? [nextP] : []);
            return (
              <div key={pm} style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 700, margin: "6px 0" }}>
                  {MODE_META[pm].emoji + " " + MODE_META[pm].title + ": " + won.length + " of " + list.length + " prizes won"}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(128px, 1fr))", gap: 8 }}>
                  {show.map((p) => {
                    const open = save.unlocked.indexOf(p.id) >= 0;
                    return (
                      <div
                        key={p.id}
                        aria-label={open ? p.name + ", won" : "Mystery prize, " + prizeNeed(p)}
                        style={{
                          ...card,
                          cursor: "default",
                          textAlign: "center",
                          padding: 8,
                          border: open ? "4px solid " + theme.text.primary : "2px dashed " + theme.border.strong,
                        }}
                      >
                        <div style={{ height: 56, display: "flex", alignItems: "center", justifyContent: "center", ...(open ? {} : { filter: "brightness(0)", opacity: 0.35 }) }}>
                          <PrizeArt id={p.id} size={52} />
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>{open ? p.name : "Next: mystery prize"}</div>
                        <div style={{ fontSize: 12, color: theme.text.secondary }}>{open ? "✓ Won!" : "🔒 " + prizeNeed(p)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div style={{ marginTop: 22, fontSize: 13, color: theme.text.secondary, lineHeight: "19px" }}>
            For the grown-up: the first seven paths are aimed at late kindergarten into 1st grade, and their numbers stay
            under 100. A star only comes from a right answer on the first tap. After a miss the player can still answer to move on,
            but that question earns no star and the streak starts over, so guessing doesn’t pay. Three first-try answers
            in a row moves a path up a level. After three in a row at level 6 a path is mastered, and more correct
            answers there don’t earn stars—try a new path for more. Pond Picnic teaches “Split it” for two-digit sums:
            add the long boats (tens), then the little capys (ones), then put them together, like 13 + 81 → 10 + 80 = 90,
            3 + 1 = 4, 90 + 4 = 94. The steps fade as streaks build, and the ✂️ Split it button stays there to help.
            Hints never give the answer, and 🔊 reads the question without the answer. Word Pond says one word from the
            reading list and the player taps it from four look-alike words; missed words come back sooner. Stars, Dress Up,
            and word practice save on this device when storage is available. Shape Garden (shapes, patterns, number rules, fractions) and Capy Measures (length, time, money, graphs, area,
            perimeter) have 50 small levels, from kindergarten warm-ups up to about 3rd grade. They use pictures, read each question
            aloud, and mix in a little review. Three first-try answers in a row, or 4 of the last 5, moves up a level; 3 missed
            questions in a row quietly moves down one level (stars and prizes are kept). A prize comes every 5 levels. A player whose
            other math paths are at level 4 or higher starts these two paths at Level 20; everyone else starts at Level 1. The
            Grown-ups screen can set any path's level. Hold the Grown-ups button for the save code
            and the word list.
            {" Capy Trivia asks " + TRIVIA_ROUND + " short questions on one topic. A speaker button reads just that line, and only when it is tapped. " + TRIVIA_STAR_AT + " or more right earns one star. After " + TRIVIA_TOPICS.length + " starred rounds, trivia is mastered and later rounds are just for fun."}
            {" Sight Words starts with 5 cards. The front of each card is the word only. Peek or Hear Word is a hint. A cold Got it (no hint) counts once per local calendar day; 3 separate days master a word and unlock the next one, up to " + sightDeck().length + ". A mastered word that gets a cold Try again drops to 2/3 days and needs one more correct day later. Try again says the word and brings it back soon. A star comes every 3 Got it answers, plus a bonus star when a word is mastered. Sign in to sync keeps progress across devices; the game still works offline."}
          </div>
          <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
            <button
              aria-label="Grown-ups: press and hold"
              onPointerDown={holdStart}
              onPointerUp={holdEnd}
              onPointerLeave={holdEnd}
              onPointerCancel={holdEnd}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                ...pill(theme, false),
                position: "relative",
                overflow: "hidden",
                userSelect: "none",
                WebkitUserSelect: "none",
                touchAction: "none",
                fontSize: 14,
              }}
            >
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: holdPct + "%",
                  background: theme.fill.accentSubtle,
                }}
              />
              <span style={{ position: "relative" }}>
                {holdPct > 0 ? "🔒 Keep holding… " + Math.round(holdPct) + "%" : "🔒 Grown-ups (press and hold)"}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {screen === "dress" ? (
        <div>
          {hasMermaid ? (
            <div style={{ display: "flex", gap: 8, margin: "16px 0 4px" }}>
              <button style={pill(theme, dressTab === "capy")} aria-pressed={dressTab === "capy"} onClick={() => setDressTab("capy")}>
                {(dressTab === "capy" ? "✓ " : "") + "Capy"}
              </button>
              <button style={pill(theme, dressTab === "mermaid")} aria-pressed={dressTab === "mermaid"} onClick={() => setDressTab("mermaid")}>
                {(dressTab === "mermaid" ? "✓ " : "") + MERMAID_NAME}
              </button>
            </div>
          ) : null}

          {dressTab === "mermaid" && hasMermaid ? (
            <div>
              <p style={{ fontSize: 18, margin: "12px 0 8px" }}>
                {"Dress up " + MERMAID_NAME + "! Pick her hair color, then a head, necklace, tail, and hold item. Tap an item you are wearing to take it off."}
              </p>
              <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", margin: "8px 0 12px" }}>
                <Mermaid
                  hair={save.hair}
                  head={save.mhead}
                  neck={save.mneck}
                  tail={save.mtail}
                  hold={save.mhold}
                  size={180}
                  seahorse={save.seahorse}
                  dolphin={save.dolphin}
                />
              </div>
              <div style={{ textAlign: "center", fontSize: 15, color: theme.text.secondary }}>{"Hair: " + hairName}</div>
              <div style={sectionTitle}>💇 Hair color</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(118px, 1fr))", gap: 8 }}>
                {MITEMS.filter((it) => it.slot === "hair").map((it) => {
                  const open = save.unlocked.indexOf(it.id) >= 0;
                  const on = save.hair === it.id;
                  return (
                    <button
                      key={it.id}
                      onClick={() => setHair(it.id)}
                      disabled={!open}
                      aria-pressed={on}
                      aria-label={it.name + " hair"}
                      style={{ ...lockedCard(open, on), display: "flex", alignItems: "center", gap: 8, padding: "8px 10px" }}
                    >
                      <HairSwatch id={it.id} />
                      <div style={{ textAlign: "left" }}>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{it.name}</div>
                        <div style={{ fontSize: 12, color: theme.text.secondary }}>
                          {open ? (on ? "✓ On" : "Tap") : "🔒 " + it.cost + " ⭐"}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              {MSLOTS.map((slot) => (
                <div key={slot}>
                  <div style={sectionTitle}>{MSLOT_META[slot].emoji + "  " + MSLOT_META[slot].title}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                    {mItemsFor(slot).map((it) => {
                      const open = save.unlocked.indexOf(it.id) >= 0;
                      const on = save[slot] === it.id;
                      return (
                        <button key={it.id} onClick={() => wearM(slot, it.id)} disabled={!open} aria-pressed={on} style={lockedCard(open, on)}>
                          <Mermaid
                            hair={save.hair}
                            head={slot === "mhead" ? it.id : "none"}
                            neck={slot === "mneck" ? it.id : "none"}
                            tail={slot === "mtail" ? it.id : "none"}
                            hold={slot === "mhold" ? it.id : "none"}
                            size={80}
                          />
                          <div style={{ fontWeight: 700, marginTop: 4 }}>{it.name}</div>
                          <div style={{ fontSize: 13, color: theme.text.secondary }}>
                            {open ? (on ? "✓ Wearing · tap to take off" : "Tap to wear") : unlockText(it)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div style={sectionTitle}>🐠 Friends and places</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                {(["seahorse", "dolphin", "ocean", "castle"] as Array<"seahorse" | "dolphin" | "ocean" | "castle">).map((k) => {
                  const it = findM(k) as MItem;
                  const open = save.unlocked.indexOf(k) >= 0;
                  const on = open && save[k];
                  return (
                    <button key={k} onClick={() => toggleFlag(k)} disabled={!open} aria-pressed={on} style={lockedCard(open, on)}>
                      <div style={{ height: 70, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <PrizeArt id={k} size={60} />
                      </div>
                      <div style={{ fontWeight: 700, marginTop: 4 }}>{it.name}</div>
                      <div style={{ fontSize: 13, color: theme.text.secondary }}>
                        {open ? (on ? "✓ On · tap to hide" : "Off · tap to show") : "🔒 " + it.cost + " stars to unlock"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <p style={{ fontSize: 18, margin: "16px 0 8px" }}>
                Dress Capy up! Mix a hat, face, neck, and hold item. Tap an item you are wearing to take it off.
              </p>
              <div style={{ display: "flex", justifyContent: "center", margin: "8px 0 18px" }}>
                <Capy hat={save.hat} face={save.face} neck={save.neck} hold={save.hold} size={160} />
              </div>
              {SLOTS.map((slot) => (
                <div key={slot} style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 20, fontWeight: 700, margin: "6px 0 8px" }}>
                    {SLOT_META[slot].emoji + "  " + SLOT_META[slot].title}
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {capyItems(slot).map((it) => {
                      const open = save.unlocked.indexOf(it.id) >= 0;
                      const on = save[slot] === it.id;
                      return (
                        <button
                          key={it.id}
                          onClick={() => wear(slot, it.id)}
                          disabled={!open}
                          aria-pressed={on}
                          style={lockedCard(open, on)}
                        >
                          <Capy
                            hat={slot === "hat" ? it.id : "none"}
                            face={slot === "face" ? it.id : "none"}
                            neck={slot === "neck" ? it.id : "none"}
                            hold={slot === "hold" ? it.id : "none"}
                            size={72}
                          />
                          <div style={{ fontWeight: 700, marginTop: 4 }}>{it.name}</div>
                          <div style={{ fontSize: 13, color: theme.text.secondary }}>
                            {open ? (on ? "✓ Wearing · tap to take off" : "Tap to wear") : unlockText(it)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {screen === "words" ? (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "16px 0 10px", flexWrap: "wrap" }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: theme.text.secondary }}>
              {WORD_META.emoji + "  " + WORD_META.title + (wpSummary ? "" : "   ·   Card " + Math.min(wpIdx + 1, wpCards.length) + " of " + wpCards.length)}
            </div>
            <div style={{ flex: 1 }} />
            {!wpSummary ? (
              <button
                className={speechStalled ? "capy-pulse" : undefined}
                style={speechStalled ? replayPulseStyle(theme) : pill(theme, false)}
                onClick={() => {
                  setSpeechStalled(false);
                  if (wpCards[wpIdx]) say(wpCards[wpIdx]);
                }}
                aria-label="Say the word again"
              >
                {speechStalled ? "🔊 Tap to hear it" : "🔊 Hear it again"}
              </button>
            ) : null}
          </div>
          {wpSummary ? (
            <div style={{ textAlign: "center", padding: "20px 0" }}>
              <div style={{ fontSize: 30, fontWeight: 700 }}>Great reading!</div>
              <div style={{ fontSize: 22, margin: "10px 0" }}>{"You earned " + wpRoundStars + " star" + (wpRoundStars === 1 ? "" : "s") + " ⭐"}</div>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 14 }}>
                <button style={{ ...pill(theme, true), fontSize: 20, padding: "12px 24px" }} onClick={startWords}>
                  Play again
                </button>
                <button style={{ ...pill(theme, false), fontSize: 20, padding: "12px 24px" }} onClick={leaveWords}>
                  Map
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, textAlign: "center", marginBottom: 6 }}>
                {"👂 Listen to " + friendName + ", then tap the word."}
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(140px, 1fr))",
                  gap: 14,
                  maxWidth: 520,
                  margin: "14px auto",
                }}
              >
                {wpChoices.map((c) => {
                  const target = wpCards[wpIdx];
                  const right = wpSolved && c === target;
                  const wrong = wpWrong.indexOf(c) >= 0;
                  const point = !wpSolved && wpWrong.length >= 3 && c === target;
                  return (
                    <button
                      key={c}
                      data-word={c}
                      aria-label={"word " + c}
                      onClick={() => wpJudge(c)}
                      disabled={!armed || wpSolved || wrong}
                      style={{
                        minHeight: 110,
                        borderRadius: 24,
                        fontSize: 52,
                        fontFamily: wordFont,
                        fontWeight: 700,
                        cursor: armed && !wpSolved && !wrong ? "pointer" : "default",
                        color: theme.text.primary,
                        opacity: wrong ? 0.45 : 1,
                        border:
                          (right || wrong || point ? "5px " : "3px ") +
                          (wrong ? "dashed " : "solid ") +
                          (right ? theme.text.success : wrong ? theme.text.warning : theme.border.strong),
                        background: right ? theme.fill.successSubtle : wrong ? theme.fill.warningSubtle : theme.bg.elevated,
                      }}
                    >
                      {(right ? "✓ " : wrong ? "✗ " : point ? "👉 " : "") + c}
                    </button>
                  );
                })}
              </div>
              <div style={{ textAlign: "center", fontSize: 18, minHeight: 28, fontWeight: 600 }}>
                {wpFeedback === "Listen…" ? "👂 Listen…" : wpFeedback}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {screen === "grownup" ? (
        <div>
          <div style={{ fontSize: 24, fontWeight: 700, margin: "16px 0 4px" }}>Grown-ups</div>
          <div style={{ fontSize: 14, color: theme.text.secondary }}>
            Move progress to another device with a save code. Nothing is sent anywhere; the code holds it all.
          </div>

          <div style={sectionTitle}>📤 Get my code</div>
          <button style={pill(theme, true)} onClick={makeCode}>
            Get my code
          </button>
          {myCode ? (
            <div style={{ marginTop: 10 }}>
              <div
                aria-label="Save code"
                data-code={myCode}
                style={{
                  fontFamily: "ui-monospace, Menlo, monospace",
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: 1,
                  lineHeight: "34px",
                  wordBreak: "break-all",
                  userSelect: "all",
                  WebkitUserSelect: "all",
                  padding: "12px 14px",
                  borderRadius: theme.radius.lg,
                  border: "2px solid " + theme.border.strong,
                  background: theme.bg.elevated,
                }}
              >
                {myCode}
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}>
                <button style={pill(theme, false)} onClick={copyCode}>
                  📋 Copy
                </button>
                <span style={{ fontSize: 14, color: theme.text.secondary }}>{copied}</span>
              </div>
              <div style={{ fontSize: 13, color: theme.text.tertiary, marginTop: 6 }}>{"This code holds: " + codePreview(save) + "."}</div>
            </div>
          ) : null}

          <div style={sectionTitle}>📥 Enter a code</div>
          <textarea
            aria-label="Enter a save code"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value);
              setPending(null);
              setCodeMsg("");
            }}
            placeholder="CAPY-XXXX-XXXX-…"
            rows={3}
            style={{
              width: "100%",
              boxSizing: "border-box",
              fontFamily: "ui-monospace, Menlo, monospace",
              fontSize: 18,
              padding: 10,
              borderRadius: theme.radius.lg,
              border: "2px solid " + theme.border.strong,
              background: theme.bg.elevated,
              color: theme.text.primary,
            }}
          />
          <div style={{ marginTop: 8 }}>
            <button style={pill(theme, false)} onClick={checkCode}>
              Check code
            </button>
          </div>
          {codeMsg ? (
            <div role="status" style={{ marginTop: 10, fontSize: 16, fontWeight: 600 }}>
              {(codeMsg.indexOf("Loaded") === 0 ? "✓ " : "⚠️ ") + codeMsg}
            </div>
          ) : null}
          {pending ? (
            <div
              style={{
                marginTop: 10,
                padding: 14,
                borderRadius: theme.radius.lg,
                border: "2px dashed " + theme.border.strong,
                background: theme.bg.elevated,
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 700 }}>{codePreview(pending)}</div>
              <div style={{ fontSize: 14, color: theme.text.secondary, margin: "6px 0 10px" }}>
                {"Load this? It replaces the progress on this device (now ⭐ " + save.stars + ")." +
                  (pending.stars < save.stars ? " ⚠️ The code has fewer stars than this device." : "")}
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button style={pill(theme, true)} onClick={confirmCode}>
                  Yes, load it
                </button>
                <button style={pill(theme, false)} onClick={() => setPending(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          <div style={sectionTitle}>🔤 Word Pond words</div>
          <div style={{ fontSize: 13, color: theme.text.secondary, marginBottom: 8 }}>
            Solid = right on the first try at least 3 times in a row. Shaky = missed last time (these come back sooner).
          </div>
          {[
            { k: "shaky", t: "⚠️ Shaky (practice these)" },
            { k: "learning", t: "🌱 Still learning" },
            { k: "solid", t: "✓ Solid" },
            { k: "new", t: "… Not seen in Word Pond yet" },
          ].map((g) => (
            <div key={g.k} aria-label={g.t} style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{g.t + " (" + groups[g.k].length + ")"}</div>
              <div style={{ fontSize: 16, fontFamily: wordFont, lineHeight: "26px" }}>
                {groups[g.k].length ? groups[g.k].map(wordLine).join(" · ") : "none"}
              </div>
            </div>
          ))}
          <div style={{ fontSize: 13, color: theme.text.tertiary }}>
            {SHAKY_WORDS.join(", ") + " start out as shaky words (shown more often) until they are answered right. New book words are added to the list when the game is updated."}
          </div>

          <div style={sectionTitle}>🎚️ Set a path's level</div>
          <div style={{ fontSize: 13, color: theme.text.secondary, marginBottom: 6, lineHeight: "19px" }}>
            Changing a level never removes stars or prizes. Moving Shape Garden or Capy Measures up also gives the prizes for the
            levels it passes. Moving Capy Trivia does not add or remove stars.
          </div>
          {PATHS.map((p) => (
            <label key={p} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "5px 0", fontSize: 16 }}>
              <span>{pathTitle(p)}</span>
              <select
                aria-label={"Level for " + pathTitle(p)}
                value={save.levels[p]}
                onChange={(e) => setPathLevel(p, parseInt(e.target.value, 10))}
                style={{ fontSize: 17, padding: "8px 10px", minHeight: 44, borderRadius: 10, border: "2px solid " + theme.border.strong, background: theme.bg.elevated, color: theme.text.primary }}
              >
                {range(maxLevel(p)).map((i) => (
                  <option key={i} value={i + 1}>
                    {"Level " + (i + 1) + " of " + maxLevel(p)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {levelMsg ? (
            <div role="status" style={{ marginTop: 6, fontSize: 15, fontWeight: 600 }}>
              {"✓ " + levelMsg}
            </div>
          ) : null}

          <div style={sectionTitle}>🌱 Path prizes</div>
          <div style={{ fontSize: 14, lineHeight: "22px" }}>
            Shape Garden and Capy Measures have their own prizes, one every 5 levels. They are won by reaching a level in that path (not by stars), so the star ladder below is unchanged.
            {PITEMS.map((p) => (
              <div key={p.id}>{(save.unlocked.indexOf(p.id) >= 0 ? "✓ " : "") + p.name + ": " + prizeNeed(p)}</div>
            ))}
          </div>

          <div style={sectionTitle}>🎁 Reward ladder</div>
          <div style={{ fontSize: 14, lineHeight: "22px" }}>
            {"Capy items: every 5–10 stars up to 150. Then " + MERMAID_NAME + "’s ladder (★ = big prize):"}
            <div style={{ columns: 2, marginTop: 6 }}>
              {ladderRows().map((r) => (
                <div key={r.cost + r.text}>
                  {(save.stars >= r.cost ? "✓ " : "") + r.cost + ": " + r.text + (r.big ? " ★" : "")}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {screen === "play" ? (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "16px 0 10px", flexWrap: "wrap" }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: theme.text.secondary }}>
              {MODE_META[mode].emoji + "  " + MODE_META[mode].title}
            </div>
            <div style={{ flex: 1 }} />
            <button
              className={speechStalled ? "capy-pulse" : undefined}
              style={speechStalled ? replayPulseStyle(theme) : pill(theme, false)}
              onClick={() => {
                setSpeechStalled(false);
                say(part.speak);
              }}
              aria-label="Read it to me"
            >
              {speechStalled ? "🔊 Tap to hear" : "🔊"}
            </button>
            {canSplit ? (
              <button style={pill(theme, false)} onClick={startSplit}>
                ✂️ Split it
              </button>
            ) : null}
            <button style={pill(theme, false)} onClick={showHint}>
              Hint
            </button>
          </div>

          {NEW_MODES.indexOf(mode) >= 0 ? (
            <div style={{ maxWidth: 360, marginBottom: 10 }}>
              <LevelBar lv={save.levels[mode]} max={NEW_MAX} theme={theme} />
            </div>
          ) : null}
          {levelNote ? (
            <div
              role="status"
              style={{
                margin: "0 0 10px",
                padding: "8px 14px",
                borderRadius: theme.radius.lg,
                border: "3px solid " + theme.text.primary,
                background: theme.fill.accentSubtle,
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              {levelNote}
            </div>
          ) : null}
          <div style={{ fontSize: multi ? 30 : 24, fontWeight: 700, lineHeight: multi ? "38px" : "32px", marginBottom: 14 }}>
            {q.prompt}
          </div>

          {showVisuals ? (
            <div
              style={{
                background: theme.fill.accentSubtle,
                borderRadius: theme.radius.xl,
                padding: 16,
                marginBottom: 16,
                border: "1px solid " + theme.border.subtle,
                display: "flex",
                gap: 22,
                flexWrap: "wrap",
                justifyContent: "center",
                alignItems: "flex-start",
              }}
            >
              {q.visuals.map((v, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 22 }}>
                  {i > 0 && (q.mode === "add" || q.visuals.length === 2) ? (
                    <div style={{ fontSize: 30, fontWeight: 700, alignSelf: "center" }}>{q.mode === "add" ? "+" : "?"}</div>
                  ) : null}
                  <Boats v={v} />
                </div>
              ))}
            </div>
          ) : null}

          {q.art ? (
            <div
              style={{
                background: theme.fill.accentSubtle,
                borderRadius: theme.radius.xl,
                padding: 16,
                marginBottom: 16,
                border: "1px solid " + theme.border.subtle,
              }}
            >
              <ArtView art={q.art} hint={hintLevel} />
            </div>
          ) : null}

          {q.board >= 0 ? (
            <div
              style={{
                background: theme.fill.accentSubtle,
                borderRadius: theme.radius.xl,
                padding: 16,
                marginBottom: 16,
                border: "1px solid " + theme.border.subtle,
              }}
            >
              <DigitBoard n={q.board} />
            </div>
          ) : null}

          {multi ? (
            <div style={{ marginBottom: 12 }}>
              {doneSteps.map((d, i) => (
                <div key={i} style={{ fontSize: 17, fontWeight: 600, color: theme.text.successDeep, margin: "4px 0" }}>
                  {"✓ " + d}
                </div>
              ))}
              {!locked ? (
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 700,
                    padding: "10px 14px",
                    borderRadius: theme.radius.lg,
                    border: "2px dashed " + theme.border.strong,
                    marginTop: 6,
                  }}
                >
                  {"👉 " + part.prompt}
                </div>
              ) : null}
            </div>
          ) : q.prompt !== part.prompt ? (
            <div style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>{part.prompt}</div>
          ) : null}

          {part.kind === "choice" ? (
            <div
              style={{
                display: "flex",
                flexDirection: part.layout === "stack" ? "column" : "row",
                justifyContent: "center",
                alignItems: part.layout === "base" ? "flex-end" : part.layout === "stack" ? "stretch" : "center",
                gap: 12,
                flexWrap: "wrap",
                margin: "8px auto 12px",
                maxWidth: part.layout === "stack" ? 380 : undefined,
              }}
            >
              {part.choices.map((c) => {
                const right = locked && String(c) === String(part.answer);
                const wrong = picked !== null && String(picked) === String(c) && String(c) !== String(part.answer);
                const art = typeof c === "string" && c.charAt(0) === "@";
                const mark = right ? "✓" : wrong ? "✗" : "";
                return (
                  <button
                    key={String(c)}
                    onClick={() => judge(c)}
                    disabled={!armed && !locked}
                    aria-label={art ? choiceLabel(String(c)) : String(c)}
                    data-choice={String(c)}
                    style={{
                      minWidth: art ? 104 : 92,
                      minHeight: art ? (part.layout === "base" ? 200 : 104) : 92,
                      padding: art ? 10 : 12,
                      borderRadius: 20,
                      fontSize: q.mode === "compare" && typeof c === "string" ? 44 : typeof c === "string" ? 26 : 32,
                      fontWeight: 700,
                      cursor: "pointer",
                      fontFamily: theme.font.family,
                      display: art ? "flex" : undefined,
                      flexDirection: "column",
                      alignItems: part.layout === "stack" ? "flex-start" : "center",
                      justifyContent: part.layout === "base" ? "flex-end" : "center",
                      gap: 4,
                      border:
                        (right || wrong ? "4px " : "3px ") +
                        (wrong ? "dashed " : "solid ") +
                        (right ? theme.text.success : wrong ? theme.text.warning : theme.border.strong),
                      background: right
                        ? theme.fill.successSubtle
                        : wrong
                          ? theme.fill.warningSubtle
                          : theme.bg.elevated,
                      color: theme.text.primary,
                    }}
                  >
                    {art ? (
                      <span style={{ display: "flex", flexDirection: "column", alignItems: part.layout === "stack" ? "flex-start" : "center", gap: 2 }}>
                        {mark ? <span style={{ fontSize: 22, lineHeight: "22px" }}>{mark}</span> : null}
                        <ChoiceFace c={String(c)} />
                      </span>
                    ) : (
                      (right ? "✓ " : wrong ? "✗ " : "") + String(c)
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div>
              <div
                style={{
                  textAlign: "center",
                  fontSize: 40,
                  fontWeight: 700,
                  minHeight: 52,
                  margin: "6px 0 12px",
                  letterSpacing: 2,
                  color: theme.text.primary,
                }}
              >
                {(locked ? "✓ " : picked !== null ? "✗ " : "") + (typed === "" ? "_" : typed)}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, maxWidth: 260, margin: "0 auto" }}>
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <button key={d} style={keyBtn()} disabled={!armed} onClick={() => typeDigit(d)}>
                    {d}
                  </button>
                ))}
                <button style={keyBtn()} onClick={() => typeDigit("back")} aria-label="Backspace">
                  ⌫
                </button>
                <button style={keyBtn()} disabled={!armed} onClick={() => typeDigit("0")}>
                  0
                </button>
                <button
                  style={{ ...keyBtn(), background: theme.fill.primary, color: theme.text.onPrimary, borderColor: theme.fill.primary }}
                  onClick={submitTyped}
                  disabled={!armed}
                >
                  Go
                </button>
              </div>
            </div>
          )}

          <div style={{ textAlign: "center", fontSize: 18, minHeight: 28, fontWeight: 600, marginTop: 16 }}>{feedback}</div>

          {masteredNote ? (
            <div
              style={{
                marginTop: 14,
                padding: "10px 14px",
                borderRadius: theme.radius.lg,
                background: theme.fill.accentSubtle,
                color: theme.text.secondary,
                fontWeight: 600,
                textAlign: "center",
                lineHeight: "22px",
              }}
            >
              <div>{masteredNote}</div>
              <div style={{ marginTop: 10 }}>
                <button style={pill(theme, false)} onClick={() => setScreen("home")}>
                  Map
                </button>
              </div>
            </div>
          ) : null}

          {misses >= 2 && !locked ? (
            <div style={{ textAlign: "center", marginTop: 10 }}>
              <button style={pill(theme, false)} onClick={() => nextQuestion(save.levels[mode], 0)}>
                Try a new question
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {screen === "trivia" ? (
        <div data-trivia-phase={trPhase}>
          {trPhase === "pick" ? (
            <div>
              <p style={{ fontSize: 18, lineHeight: "26px", margin: "16px 0 12px" }}>
                {"Pick one topic. " + triviaBlurb() + " Tap a speaker if you want to hear the words."}
              </p>
              <button style={{ ...pill(theme, true), width: "100%", minHeight: 64, fontSize: 22, marginBottom: 12 }} onClick={surpriseTrivia}>
                {"🎲 Surprise me!"}
              </button>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                {TRIVIA_TOPICS.map((topic, i) => (
                  <button key={topic.id} data-topic={topic.id} style={{ ...card, minHeight: 84 }} onClick={() => startTriviaRound(i)}>
                    <div style={{ fontSize: 28 }}>{topic.emoji}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{topic.title}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {trPhase === "ask" && trCards[trIdx] ? (
            <div style={{ maxWidth: 560, margin: "0 auto" }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: theme.text.secondary, marginTop: 16 }}>
                {TRIVIA_TOPICS[trTopic].emoji + "  " + TRIVIA_TOPICS[trTopic].title}
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }} aria-live="polite">
                {"Question " + (trIdx + 1) + " of " + trCards.length + "  ·  ✓ " + trCorrect + " right"}
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", margin: "10px 0" }} aria-hidden="true">
                {trMarks.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      border: "2px solid " + theme.text.primary,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 700,
                      background: theme.bg.elevated,
                    }}
                  >
                    {m === "yes" ? "✓" : m === "no" ? "✗" : i === trIdx ? String(i + 1) : "·"}
                  </div>
                ))}
              </div>
              <div aria-hidden="true" style={{ fontSize: 72, lineHeight: "84px", textAlign: "center" }}>
                {trCards[trIdx].emoji}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 14px" }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: 28, fontWeight: 700, lineHeight: "36px" }}>{trCards[trIdx].prompt}</div>
                <button type="button" aria-label="Read the question" onClick={() => say(trCards[trIdx].prompt)} style={hearBtn}>
                  🔊
                </button>
              </div>
              {trCards[trIdx].options.map((opt, i) => {
                const show = trLocked;
                const right = show && i === trCards[trIdx].correct;
                const wrong = show && trPicked === i && i !== trCards[trIdx].correct;
                const mark = right ? "✓ " : wrong ? "✗ " : "";
                return (
                  <div key={opt} style={{ display: "flex", gap: 8, alignItems: "stretch", marginBottom: 10 }}>
                    <button
                      type="button"
                      onClick={() => answerTrivia(i)}
                      disabled={trLocked}
                      style={{
                        flex: 1,
                        minHeight: 84,
                        padding: "12px 16px",
                        borderRadius: 20,
                        fontSize: 26,
                        fontWeight: 700,
                        textAlign: "left",
                        cursor: "pointer",
                        fontFamily: theme.font.family,
                        opacity: 1,
                        color: theme.text.primary,
                        border: (right || wrong ? "4px " : "3px ") + (wrong ? "dashed " : "solid ") + (right ? theme.text.success : wrong ? theme.text.warning : theme.border.strong),
                        background: right ? theme.fill.successSubtle : wrong ? theme.fill.warningSubtle : theme.bg.elevated,
                      }}
                    >
                      {mark + opt}
                    </button>
                    <button type="button" aria-label={"Read this answer: " + opt} onClick={() => say(opt)} style={{ ...hearBtn, minHeight: 84 }}>
                      🔊
                    </button>
                  </div>
                );
              })}
              <div role="status" style={{ textAlign: "center", fontSize: 20, fontWeight: 700, minHeight: 32, marginTop: 6 }}>
                {trLocked
                  ? trPicked === trCards[trIdx].correct
                    ? "✓ Yes! That's right."
                    : "✗ Not this one.  ✓ " + trCards[trIdx].options[trCards[trIdx].correct]
                  : ""}
              </div>
              {trLocked ? (
                <button type="button" style={{ ...pill(theme, true), width: "100%", minHeight: 68, fontSize: 22, marginTop: 8 }} onClick={triviaNext}>
                  {trIdx + 1 >= trCards.length ? "See my score" : "Next question"}
                </button>
              ) : null}
            </div>
          ) : null}

          {trPhase === "result" ? (
            <div style={{ maxWidth: 560, margin: "12px auto 0", textAlign: "center" }} data-trivia-score={trCorrect} data-trivia-star={trGotStar ? "yes" : "no"}>
              <div style={{ fontSize: 40, fontWeight: 700, marginTop: 8 }}>
                {trCorrect + " out of " + trCards.length}
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", margin: "12px 0" }} aria-hidden="true">
                {trMarks.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      border: "2px solid " + theme.text.primary,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 22,
                      fontWeight: 700,
                      background: theme.bg.elevated,
                    }}
                  >
                    {m === "yes" ? "✓" : "✗"}
                  </div>
                ))}
              </div>
              {trGotStar ? (
                <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>{"⭐ You earned a star!"}</div>
              ) : save.triviaMastered ? (
                <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{"✓ This path is mastered, so this round is just for fun."}</div>
              ) : (
                <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
                  {"✓ Nice try! Get " + triviaStarNeed(trCards.length) + " out of " + trCards.length + " to earn a star."}
                </div>
              )}
              {trGotStar && save.triviaMastered ? (
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{"✓ Trivia stars are all done. You can keep playing for fun."}</div>
              ) : null}
              <div style={{ maxWidth: 360, margin: "0 auto 14px", textAlign: "left" }}>
                {save.triviaMastered ? (
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{"⭐ Mastered"}</div>
                ) : (
                  <LevelBar lv={save.levels.trivia} max={TRIVIA_TOPICS.length} theme={theme} />
                )}
              </div>
              <button type="button" style={{ ...pill(theme, true), width: "100%", minHeight: 64, fontSize: 20, marginBottom: 8 }} onClick={() => startTriviaRound(trTopic)}>
                {"Play " + TRIVIA_TOPICS[trTopic].title + " again"}
              </button>
              <button type="button" style={{ ...pill(theme, false), width: "100%", minHeight: 64, fontSize: 20, marginBottom: 8 }} onClick={surpriseTrivia}>
                {"🎲 Surprise me!"}
              </button>
              <button
                type="button"
                style={{ ...pill(theme, false), width: "100%", minHeight: 64, fontSize: 20 }}
                onClick={() => {
                  quiet();
                  setTrPhase("pick");
                }}
              >
                Pick another topic
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {screen === "sight" ? (
        <div data-sight="1" data-sight-deck={sightDeckTick} style={{ marginTop: 12 }}>
          <div
            aria-label={"Unlocked " + save.sight.unlockedCount + " of " + sightDeck().length + ", mastered " + save.sight.mastered.length + " of " + sightDeck().length}
            style={{
              display: "inline-block",
              background: theme.bg.elevated,
              border: "3px solid " + theme.text.primary,
              borderRadius: theme.radius.full,
              padding: "8px 14px",
              fontSize: 16,
              fontWeight: 700,
              marginBottom: 10,
            }}
          >
            {"🔓 Unlocked: " + save.sight.unlockedCount + " / " + sightDeck().length + "   ★ Mastered: " + save.sight.mastered.length + " / " + sightDeck().length}
          </div>
          {sightBanner ? (
            <div
              role="status"
              style={{
                marginBottom: 10,
                padding: "10px 14px",
                borderRadius: theme.radius.lg,
                background: theme.bg.elevated,
                border: "4px solid " + theme.text.primary,
                fontWeight: 700,
                fontSize: 18,
              }}
            >
              {sightBanner.indexOf("New word unlocked") >= 0 ? "✨ " + sightBanner : "★ " + sightBanner}
            </div>
          ) : null}
          <div
            key={"card-" + sightAnim}
            className="capy-sight-pop"
            data-sight-front="word-only"
            data-hint-used={sightHintUsed ? "1" : "0"}
            data-peek-open={sightPeekOpen ? "1" : "0"}
            aria-label={"Sight word " + sightWord + ". Read the letters. Use Peek or Hear Word if you need a hint."}
            onTouchStart={(e) => {
              R.sightSwipeX = e.changedTouches[0] ? e.changedTouches[0].clientX : null;
            }}
            onTouchEnd={(e) => {
              if (R.sightSwipeX == null || !e.changedTouches[0]) return;
              const dx = e.changedTouches[0].clientX - R.sightSwipeX;
              R.sightSwipeX = null;
              if (dx <= -50) skipSight(1);
              else if (dx >= 50) skipSight(-1);
            }}
            style={{
              position: "relative",
              width: "100%",
              minHeight: 220,
              margin: "4px 0 12px",
              borderRadius: 28,
              border: sightMastered(save.sight, sightWord) ? "8px solid " + theme.text.primary : "6px solid " + theme.border.strong,
              background: theme.bg.elevated,
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: SIGHT_FONT,
              color: theme.text.primary,
              padding: 16,
              boxSizing: "border-box",
            }}
          >
            <span aria-hidden="true" className="capy-sight-spark" style={{ position: "absolute", top: 16, right: 22, fontSize: 28 }}>✨</span>
            <span aria-hidden="true" className="capy-sight-spark" style={{ position: "absolute", top: 28, left: 22, fontSize: 22, animationDelay: "80ms" }}>⭐</span>
            <div style={{ fontSize: "clamp(48px, 14vw, 112px)", fontWeight: 700, lineHeight: 1.05, fontFamily: SIGHT_FONT }}>{sightWord}</div>
            {sightPeekOpen ? (
              <div aria-label={"Hint: " + sightWord} style={{ marginTop: 10, padding: "6px 12px", borderRadius: 16, border: "3px dashed " + theme.text.primary, fontWeight: 700 }}>
                {"🔤 " + sightWord + " — read the letters"}
              </div>
            ) : (
              <div style={{ marginTop: 10, fontSize: 16, fontWeight: 700 }}>Read the letters</div>
            )}
            <div aria-label={sightDayProgressLabel(sightWordRec(save.sight, sightWord).box, sightWordRec(save.sight, sightWord).needsReview)} style={{ marginTop: 12, fontSize: 18, fontWeight: 700, border: sightMastered(save.sight, sightWord) ? "3px solid " + theme.text.primary : "3px dashed " + theme.text.primary, borderRadius: 12, padding: "4px 10px" }}>
              {sightDayProgressLabel(sightWordRec(save.sight, sightWord).box, sightWordRec(save.sight, sightWord).needsReview)}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              onClick={() => peekSightWord()}
              aria-label="Peek"
              style={{ ...pill(theme, false), minHeight: 64, minWidth: 140, fontSize: 22, border: "4px dashed " + theme.text.primary }}
            >
              👀 Peek
            </button>
            <button
              onClick={() => hearSightWord()}
              aria-label="Hear Word"
              style={{ ...pill(theme, false), minHeight: 64, minWidth: 180, fontSize: 22, border: "4px solid " + theme.text.primary }}
            >
              🔊 Hear Word
            </button>
          </div>
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            <button
              onClick={() => sightGotIt()}
              disabled={sightAnswered}
              aria-label="Got it"
              style={{
                minHeight: 72,
                minWidth: 170,
                padding: "10px 18px",
                borderRadius: 24,
                border: "6px solid " + theme.text.primary,
                background: theme.bg.elevated,
                color: theme.text.primary,
                fontSize: 24,
                fontWeight: 700,
                fontFamily: theme.font.family,
                cursor: sightAnswered ? "default" : "pointer",
                opacity: sightAnswered ? 0.55 : 1,
              }}
            >
              ✓ Got it
            </button>
            <button
              onClick={() => sightTryAgain()}
              disabled={sightAnswered}
              aria-label="Try again"
              style={{
                minHeight: 72,
                minWidth: 170,
                padding: "10px 18px",
                borderRadius: 24,
                border: "5px dashed " + theme.text.primary,
                background: theme.bg.elevated,
                color: theme.text.primary,
                fontSize: 24,
                fontWeight: 700,
                fontFamily: theme.font.family,
                cursor: sightAnswered ? "default" : "pointer",
                opacity: sightAnswered ? 0.55 : 1,
              }}
            >
              ✗ Try again
            </button>
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            <button onClick={() => skipSight(-1)} aria-label="Previous card" style={{ ...pill(theme, false), minHeight: 52, minWidth: 110 }}>
              ⬅ Prev
            </button>
            <button onClick={() => skipSight(1)} aria-label="Next card" style={{ ...pill(theme, false), minHeight: 52, minWidth: 110 }}>
              Next ➡
            </button>
          </div>
          <div style={{ textAlign: "center", fontSize: 18, fontWeight: 700, minHeight: 28, marginTop: 8 }}>{sightToast}</div>
        </div>
      ) : null}

      {sightPromptOpen && !readCapyAuth(storage()) ? (
        <div role="dialog" aria-label="Sign in to save progress" style={{ position: "fixed", inset: 0, background: "rgba(59,42,26,0.35)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 20 }}>
          <div style={{ width: "min(420px, 100%)", background: theme.bg.elevated, border: "3px solid " + theme.text.primary, borderRadius: 20, padding: 18 }}>
            <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Sign in to save progress</div>
            <p style={{ marginTop: 0 }}>Progress stays on this device either way. Sign in with the Reader or Admin passphrase to copy it across devices.</p>
            <label htmlFor="capy-prompt-pass">Passphrase</label>
            <input id="capy-prompt-pass" type="password" autoComplete="current-password" value={sightPass} onChange={(e) => setSightPass(e.target.value)} style={{ width: "100%", minHeight: 48, fontSize: 18, margin: "8px 0" }} />
            {sightAuthError ? <p>{sightAuthError}</p> : null}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" style={{ ...pill(theme, true), minHeight: 52 }} onClick={() => { submitCapySignIn(); }}>Sign in</button>
              <button type="button" style={{ ...pill(theme, false), minHeight: 52, border: "3px dashed " + theme.text.primary }} onClick={() => {
                try {
                  const s = storage();
                  if (s) s.setItem(SIGHT_PROMPT_KEY, "dismissed");
                } catch (e) { /* ignore */ }
                setSightPromptOpen(false);
                setSightPass("");
              }}>Not now</button>
            </div>
          </div>
        </div>
      ) : null}

      {sightAuthOpen ? (
        <div role="dialog" aria-label="Sign in to sync" style={{ position: "fixed", inset: 0, background: "rgba(59,42,26,0.35)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 21 }}>
          <div style={{ width: "min(420px, 100%)", background: theme.bg.elevated, border: "3px solid " + theme.text.primary, borderRadius: 20, padding: 18 }}>
            <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Sign in to sync</div>
            <p style={{ marginTop: 0 }}>Progress stays on this device either way. Sign in to copy it across devices.</p>
            <label htmlFor="capy-auth-pass">Passphrase</label>
            <input id="capy-auth-pass" type="password" autoComplete="current-password" value={sightPass} onChange={(e) => setSightPass(e.target.value)} style={{ width: "100%", minHeight: 48, fontSize: 18, margin: "8px 0" }} />
            {sightAuthError ? <p>{sightAuthError}</p> : null}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" style={{ ...pill(theme, true), minHeight: 52 }} onClick={() => { submitCapySignIn(); }}>Sign in</button>
              <button type="button" style={{ ...pill(theme, false), minHeight: 52 }} onClick={() => { setSightAuthOpen(false); setSightPass(""); }}>Cancel</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
