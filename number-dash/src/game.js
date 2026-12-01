import * as Adapt from "./adaptive.js";
import * as Save from "./save.js";

const NUM_WORDS = {
  1: "one", 2: "two", 3: "three", 4: "four", 5: "five",
  6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten",
  11: "eleven", 12: "twelve", 13: "thirteen", 14: "fourteen", 15: "fifteen",
  16: "sixteen", 17: "seventeen", 18: "eighteen", 19: "nineteen", 20: "twenty",
  21: "twenty-one", 31: "thirty-one", 51: "fifty-one", 71: "seventy-one", 91: "ninety-one"
};

const LETTER_SOUND = {
  a: "ah", b: "buh", c: "kuh", d: "duh", e: "eh", f: "fff", g: "guh", h: "huh",
  i: "ih", j: "juh", k: "kuh", l: "lll", m: "mmm", n: "nnn", o: "oh", p: "puh",
  q: "kwuh", r: "rrr", s: "sss", t: "tuh", u: "uh", v: "vvv", w: "wuh", x: "ks",
  y: "yuh", z: "zzz"
};

function numberWord(n) {
  return NUM_WORDS[Number(n)] || String(n);
}

function letterSound(ch) {
  const s = LETTER_SOUND[String(ch).toLowerCase()];
  return s ? (String(ch).toUpperCase() + " says " + s + ".") : "";
}

/* ---------- audio ---------- */
let actx = null;
function audioCtx() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) actx = new AC();
  }
  return actx;
}
function beep(freq, dur, type, gain, slide) {
  const c = audioCtx();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type || "sine";
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain || 0.08, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function sfx(kind) {
  try {
    if (kind === "boing") beep(180, 0.28, "square", 0.07, 70);
    else if (kind === "star") { beep(660, 0.12, "sine", 0.07); setTimeout(() => beep(880, 0.14, "sine", 0.06), 70); }
    else if (kind === "cheer") { beep(523, 0.12, "sine", 0.07); setTimeout(() => beep(659, 0.12, "sine", 0.07), 90); setTimeout(() => beep(784, 0.22, "sine", 0.08), 180); }
    else if (kind === "wrong") { beep(260, 0.16, "triangle", 0.05); setTimeout(() => beep(220, 0.2, "triangle", 0.05), 120); }
    else if (kind === "whoosh") beep(420, 0.1, "sine", 0.04, 220);
  } catch (e) { /* ignore */ }
}

/* Speech follows the same pattern as Capy Math and the counting game,
   which already work on the same iPads: cancel(), new Utterance, set rate/pitch,
   speak() immediately. Do not assign utterance.voice or lang — on iOS that can
   fail silently. The first speak() must run inside a user gesture (the Play tap);
   later prompts from the game loop then work. */
const voice = {
  current: null,
  primer: null,
  startWatch: null,
  resumeTimer: null,

  nudgeOn() {
    const b = document.getElementById("hearBtn");
    if (b && !b.hidden) b.classList.add("nudge");
  },
  nudgeOff() {
    const b = document.getElementById("hearBtn");
    if (b) b.classList.remove("nudge");
  },
  clearStartWatch() {
    if (this.startWatch) {
      clearTimeout(this.startWatch);
      this.startWatch = null;
    }
  },
  armNudge() {
    this.clearStartWatch();
    this.startWatch = setTimeout(() => {
      this.startWatch = null;
      this.nudgeOn();
    }, 1500);
  },
  ensureResumeWatch() {
    if (this.resumeTimer) return;
    this.resumeTimer = setInterval(() => {
      try {
        const synth = window.speechSynthesis;
        if (synth && synth.paused && (synth.speaking || synth.pending) && synth.resume) synth.resume();
      } catch (e) { /* ignore */ }
    }, 4000);
  },
  resumeIfNeeded() {
    try {
      const synth = window.speechSynthesis;
      if (synth && synth.paused && synth.resume) synth.resume();
    } catch (e) { /* ignore */ }
  },

  /* Must be called synchronously from a click/tap (Play or the speaker). */
  unlock() {
    const synth = window.speechSynthesis;
    const Ctor = window.SpeechSynthesisUtterance;
    if (!synth || !Ctor) return;
    this.resumeIfNeeded();
    this.ensureResumeWatch();
    try {
      // A short real word unlocks iOS more reliably than an empty utterance.
      const u = new Ctor("Vroom!");
      u.rate = 1;
      u.pitch = 1.15;
      this.primer = u;
      this.current = u;
      synth.speak(u);
      this.resumeIfNeeded();
    } catch (e) { /* no voice available */ }
  },

  cancel() {
    this.clearStartWatch();
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
  },

  // interrupt is kept for call-site compatibility; we always cancel-then-speak,
  // matching the other games.
  say(text, interrupt) {
    if (!text) return;
    const synth = window.speechSynthesis;
    const Ctor = window.SpeechSynthesisUtterance;
    if (!synth || !Ctor) return;
    this.ensureResumeWatch();
    this.resumeIfNeeded();
    try { synth.cancel(); } catch (e) {}
    const u = new Ctor(String(text));
    u.rate = 0.85;
    u.pitch = 1.15;
    this.current = u;
    u.onstart = () => {
      this.clearStartWatch();
      this.nudgeOff();
      this.resumeIfNeeded();
    };
    u.onend = () => { if (this.current === u) this.current = null; };
    u.onerror = () => { if (this.current === u) this.current = null; };
    this.armNudge();
    try {
      synth.speak(u);
      this.resumeIfNeeded();
    } catch (e) { /* no voice available */ }
  }
};

/* ---------- DOM ---------- */
const $ = (id) => document.getElementById(id);
const canvas = $("c");
const ctx = canvas.getContext("2d", { alpha: false });
const hud = $("hud");
const starBox = $("starBox");
const hearBtn = $("hearBtn");
const toastEl = $("toast");
const live = $("live");

const NUM_LANES = 5;
const LANE_MID = 2;

let save = Save.loadSave();

let screen = "start"; // start | play | garage | grown
let running = false;
let paused = false;
let lane = LANE_MID;
let laneX = LANE_MID;
let cam = 0;
let speedMul = 1;
let slowT = 0;
let wobble = 0;
let objects = [];
let sparkles = [];
let mode = "free";
let freeLeft = 3.6;
let round = null;
let repeatItem = null;
let lastTs = 0;
let raf = 0;
let holdTimer = 0;
let holdStartAt = 0;

const BASE_SPEED = 26;
const FAR = 110;
const NEAR = 6;

function setStarsUi() {
  starBox.textContent = "⭐ " + save.stars;
}

function showToast(msg, ms) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  live.textContent = msg;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove("show"), ms || 1600);
}

function hidePrompt() {
  if (hearBtn) {
    hearBtn.hidden = true;
    hearBtn.setAttribute("aria-hidden", "true");
  }
}

function showHearBtn() {
  if (hearBtn) {
    hearBtn.hidden = false;
    hearBtn.setAttribute("aria-hidden", "false");
  }
}

function replayPrompt() {
  if (!round || !round.speak) return;
  // This runs in a tap, the same way the other games' speaker buttons work.
  voice.say(round.speak, true);
}

/* ---------- rounds ---------- */
function pickStrand() {
  const names = Adapt.enabledStrands(save);
  return names[Math.floor(Math.random() * names.length)];
}

function buildRound(forced) {
  const strand = (forced && forced.strand) || pickStrand();
  const st = save.strands[strand];
  const level = st.level;
  let item, mark, prompt, speak, yes, dots = "", labels, correctLane;
  let kind = strand;
  let pool;

  if (strand === "numbers") {
    pool = Adapt.numbersPool(level);
    item = (forced && forced.item) || Adapt.pickItem(st, pool);
    const n = item;
    mark = String(n);
    prompt = "Find the " + n;
    speak = "Find the " + n;
    yes = numberWord(n) + "!";
    const decoys = Adapt.pickDecoys("numbers", level, n, pool);
    labels = Adapt.shuffle([String(n)].concat(decoys));
  } else if (strand === "letters") {
    pool = Adapt.lettersPool(level);
    item = (forced && forced.item) || Adapt.pickItem(st, pool);
    if (level >= 3) {
      const lower = String(item).toLowerCase();
      const upper = lower.toUpperCase();
      item = lower;
      mark = upper;
      prompt = "Find little " + lower;
      speak = "Find little " + lower;
      yes = "Little " + lower + "!";
      const decoys = Adapt.pickDecoys("letters", level, lower, pool);
      labels = Adapt.shuffle([lower].concat(decoys));
    } else {
      const ch = String(item);
      mark = ch;
      const isUpper = level === 1;
      prompt = isUpper ? "Find the letter " + ch : "Find little " + ch;
      speak = prompt;
      yes = (isUpper ? ch : "Little " + ch) + "!";
      const decoys = Adapt.pickDecoys("letters", level, ch, pool);
      labels = Adapt.shuffle([ch].concat(decoys));
    }
  } else {
    const facts = Adapt.addPool(level);
    const ids = facts.map((f) => f.id);
    item = (forced && forced.item) || Adapt.pickItem(st, ids);
    let fact = facts.filter((f) => f.id === item)[0] || facts[0];
    item = fact.id;
    mark = "?";
    prompt = fact.a + " and " + fact.b + ", how many?";
    speak = fact.a + " stars and " + fact.b + " star" + (fact.b === 1 ? "" : "s") + ", how many?";
    yes = numberWord(fact.sum) + "!";
    if (Adapt.showAddDots(level)) {
      dots = "★".repeat(fact.a) + "  +  " + "★".repeat(fact.b);
    }
    const decoyNums = Adapt.pickDecoys("numbers", 2, fact.sum, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    labels = Adapt.shuffle([String(fact.sum)].concat(decoyNums));
  }

  correctLane = labels.indexOf(labels.filter((l, i, a) => {
    if (strand === "adding") {
      const facts = Adapt.addPool(level);
      const fact = facts.filter((f) => f.id === item)[0];
      return l === String(fact.sum);
    }
    if (strand === "letters" && level >= 3) return l === String(item).toLowerCase();
    return l === String(item) || l === String(mark);
  })[0]);
  if (correctLane < 0) correctLane = 0;
  // Recompute correctly
  if (strand === "adding") {
    const facts = Adapt.addPool(level);
    const fact = facts.filter((f) => f.id === item)[0];
    correctLane = labels.indexOf(String(fact.sum));
  } else if (strand === "letters" && level >= 3) {
    correctLane = labels.indexOf(String(item).toLowerCase());
  } else {
    correctLane = labels.indexOf(String(item));
    if (correctLane < 0) correctLane = labels.indexOf(String(mark));
  }
  if (correctLane < 0) correctLane = 0;

  return {
    strand, item, labels, correctLane, prompt, mark, speak, yes, dots,
    resolved: false, dist: FAR
  };
}

function spawnObstaclesAndStars(budget) {
  // A few collectible stars and maybe one obstacle, not overlapping a future gate zone
  const nStars = Math.random() < 0.7 ? 1 : 2;
  for (let i = 0; i < nStars; i++) {
    objects.push({ type: "star", lane: Math.floor(Math.random() * NUM_LANES), dist: 40 + i * 22 + Math.random() * 10, taken: false });
  }
  if (Math.random() < 0.55) {
    const typ = Math.random() < 0.5 ? "cone" : "puddle";
    const ln = Math.floor(Math.random() * NUM_LANES);
    objects.push({ type: typ, lane: ln, dist: 55 + Math.random() * 25, taken: false });
  }
}

function beginFree() {
  mode = "free";
  hidePrompt();
  freeLeft = 3.2 + Math.random() * 1.4;
  spawnObstaclesAndStars();
}

function beginGates(forced) {
  mode = "gates";
  round = buildRound(forced || (repeatItem ? { strand: repeatItem.strand, item: repeatItem.item } : null));
  repeatItem = null;
  objects = []; // clear the road so the child can focus on the five symbols
  objects.push({ type: "gates", dist: FAR, labels: round.labels, taken: false });
  showHearBtn();
  voice.say(round.speak, true);
  live.textContent = round.prompt;
}

function awardStar() {
  const before = save.stars;
  save.stars += 1;
  const after = save.stars;
  setStarsUi();
  Save.writeSave(save);
  const reward = Save.nextReward(before);
  if (reward && reward.cost <= after && reward.cost > before) {
    showToast("New garage prize! " + reward.name, 2200);
  }
}

function resolveGate(chosenLane) {
  if (!round || round.resolved) return;
  round.resolved = true;
  const ok = chosenLane === round.correctLane;
  const shown = round.labels[chosenLane];
  save.strands[round.strand] = Adapt.recordAnswer(save.strands[round.strand], String(round.item), ok);
  if (round.strand === "numbers" && Adapt.isAddingUnlocked(save)) save.strands.adding.unlocked = true;
  Save.writeSave(save);

  if (ok) {
    sfx("cheer");
    burstSparkles();
    awardStar();
    showToast("✓  " + round.yes, 1400);
    let line = round.yes;
    const sound = (round.strand === "letters") ? letterSound(round.item) : "";
    if (sound) line = round.yes + " " + sound;
    voice.say(line, false);
    hidePrompt();
    setTimeout(beginFree, 700);
  } else {
    sfx("wrong");
    const got = round.strand === "adding" ? numberWord(shown) : (NUM_WORDS[shown] ? numberWord(shown) : String(shown));
    const msg = "That's " + got + ". Let's find the right one!";
    showToast("✗  That's " + shown + ". Let's try again!", 2000);
    voice.say("That's " + got + ". Let's find the right one!", true);
    repeatItem = { strand: round.strand, item: round.item };
    hidePrompt();
    setTimeout(beginFree, 900);
  }
}

function burstSparkles() {
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16;
    sparkles.push({ x: 0.5, y: 0.72, vx: Math.cos(a) * 0.18, vy: Math.sin(a) * 0.22, t: 0, life: 0.7, shape: i % 3 });
  }
}

/* ---------- input ---------- */
function setLane(next) {
  const n = Math.max(0, Math.min(NUM_LANES - 1, next));
  if (n === lane) return;
  lane = n;
  sfx("whoosh");
}

function onPointer(e, down) {
  if (!running || paused || screen !== "play") return;
  if (e.target && e.target.closest && e.target.closest("button")) return;
  if (!down) return;
  const x = e.clientX != null ? e.clientX : (e.touches && e.touches[0] && e.touches[0].clientX);
  if (x == null) return;
  const mid = window.innerWidth / 2;
  if (x < mid) setLane(lane - 1);
  else setLane(lane + 1);
  e.preventDefault && e.preventDefault();
}

let swipeX = null;
function onTouchStart(e) {
  if (e.touches && e.touches[0]) swipeX = e.touches[0].clientX;
  onPointer(e.touches && e.touches[0] ? e.touches[0] : e, true);
}
function onTouchEnd(e) {
  swipeX = null;
}
function onTouchMove(e) {
  if (!running || screen !== "play" || swipeX == null || !e.touches || !e.touches[0]) return;
  const x = e.touches[0].clientX;
  const dx = x - swipeX;
  if (dx > 50) { setLane(lane + 1); swipeX = x; }
  else if (dx < -50) { setLane(lane - 1); swipeX = x; }
}

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { setLane(lane - 1); e.preventDefault(); }
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { setLane(lane + 1); e.preventDefault(); }
  if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
}, { passive: false });

canvas.addEventListener("pointerdown", (e) => onPointer(e, true));
canvas.addEventListener("touchstart", onTouchStart, { passive: false });
canvas.addEventListener("touchmove", onTouchMove, { passive: false });
canvas.addEventListener("touchend", onTouchEnd);
if (hearBtn) {
  let lastHear = 0;
  const onHear = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const now = Date.now();
    if (now - lastHear < 400) return;
    lastHear = now;
    replayPrompt();
  };
  // click is the path that already works in the other iPad games; pointerdown
  // is an extra gesture in case click is delayed or suppressed.
  hearBtn.addEventListener("click", onHear);
  hearBtn.addEventListener("pointerdown", onHear);
}

document.addEventListener("visibilitychange", () => {
  paused = document.hidden;
  if (paused) {
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
  } else {
    lastTs = 0;
    voice.resumeIfNeeded();
  }
});

/* ---------- render ---------- */
function resize() {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.max(1, Math.floor(w * dpr));
  canvas.height = Math.max(1, Math.floor(h * dpr));
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);

function roadMetrics(dist) {
  const W = window.innerWidth, H = window.innerHeight;
  const horizon = Math.max(70, H * 0.28);
  const z = dist + 8;
  const scale = 260 / z;
  const margin = Math.max(10, Math.min(22, W * 0.028));
  // Full width on phones; cap on large desktops so signs stay a friendly size.
  const maxRoadW = Math.min(W - 2 * margin, 820);
  // Shallow perspective: mid-distance gates stay large enough to read,
  // and the road is never wider than maxRoadW, so all five signs stay on screen.
  const nearT = Math.max(0, Math.min(1, (FAR - dist) / (FAR - NEAR)));
  const easeT = Math.pow(nearT, 0.55);
  const farW = Math.max(120, maxRoadW * 0.28);
  const roadW = farW + (maxRoadW - farW) * easeT;
  return { W, H, horizon, z, scale, margin, maxRoadW, roadW };
}

function project(dist, laneI) {
  const m = roadMetrics(dist);
  const laneW = m.roadW / NUM_LANES;
  const x = m.W / 2 + (laneI - LANE_MID) * laneW;
  const t = 1 - (dist - NEAR) / (FAR - NEAR);
  const ease = Math.pow(Math.max(0, Math.min(1, t)), 1.25);
  const y = m.horizon + (m.H - 36 - m.horizon) * ease;
  return { x, y, scale: m.scale, roadW: m.roadW, laneW, horizon: m.horizon, margin: m.margin };
}

function drawRoad(W, H) {
  const horizon = Math.max(70, H * 0.28);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 40);
  sky.addColorStop(0, "#9AD4F0");
  sky.addColorStop(1, "#E8F6FF");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // sun
  ctx.fillStyle = "#FFE58A";
  ctx.beginPath();
  ctx.arc(W * 0.82, horizon * 0.45, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#E8C35A";
  ctx.lineWidth = 2;
  ctx.stroke();

  // hills
  ctx.fillStyle = "#8FBF88";
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  ctx.quadraticCurveTo(W * 0.2, horizon - 36, W * 0.4, horizon);
  ctx.quadraticCurveTo(W * 0.62, horizon - 44, W, horizon - 8);
  ctx.lineTo(W, horizon + 8);
  ctx.lineTo(0, horizon + 8);
  ctx.fill();

  const near = project(NEAR, LANE_MID);
  const far = project(FAR, LANE_MID);
  const bottomY = H;
  const roadNear = near.roadW;
  const roadFar = far.roadW;

  // grass
  const ground = ctx.createLinearGradient(0, horizon, 0, H);
  ground.addColorStop(0, "#B8D99A");
  ground.addColorStop(1, "#8FBF70");
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizon, W, H - horizon);

  const lx0 = W / 2 - roadFar / 2, rx0 = W / 2 + roadFar / 2;
  const lx1 = W / 2 - roadNear / 2, rx1 = W / 2 + roadNear / 2;

  ctx.beginPath();
  ctx.moveTo(lx0, far.horizon);
  ctx.lineTo(rx0, far.horizon);
  ctx.lineTo(rx1, bottomY);
  ctx.lineTo(lx1, bottomY);
  ctx.closePath();
  ctx.fillStyle = "#6B7280";
  ctx.fill();

  // edges
  ctx.strokeStyle = "#F5D76E";
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(lx0, far.horizon); ctx.lineTo(lx1, bottomY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(rx0, far.horizon); ctx.lineTo(rx1, bottomY); ctx.stroke();

  // lane dashes
  const dashes = 14;
  for (let i = 0; i < dashes; i++) {
    const d0 = (i / dashes) * (FAR - NEAR) + ((cam * 18) % ((FAR - NEAR) / dashes));
    const d1 = d0 + (FAR - NEAR) / dashes * 0.45;
    if (d1 < NEAR || d0 > FAR) continue;
    // Four divider lines between the five lanes
    for (const k of [-1.5, -0.5, 0.5, 1.5]) {
      const a = project(Math.max(NEAR, d0), LANE_MID);
      const b = project(Math.min(FAR, d1), LANE_MID);
      const wa = (a.roadW / NUM_LANES) * k;
      const wb = (b.roadW / NUM_LANES) * k;
      ctx.strokeStyle = "#F8FAFC";
      ctx.lineWidth = Math.max(2, a.scale * 0.12);
      ctx.beginPath();
      ctx.moveTo(W / 2 + wa, a.y);
      ctx.lineTo(W / 2 + wb, b.y);
      ctx.stroke();
    }
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCar(W, H) {
  const p = project(NEAR + 0.5, laneX);
  // Size the car to roughly one lane so five lanes still look clear.
  const s = Math.max(0.45, Math.min(1.05, (p.laneW * 1.12) / 140));
  const x = p.x;
  const y = H - Math.max(48, 70 * s);
  ctx.save();
  ctx.translate(x, y);
  const wiggle = Math.sin(wobble * 28) * wobble * 10;
  ctx.rotate((wiggle * Math.PI) / 180);
  ctx.scale(s, s);

  const paint = (Save.CAR_COLORS.filter((c) => c.id === save.color)[0] || Save.CAR_COLORS[0]).paint;

  // shadow
  ctx.fillStyle = "rgba(27,42,74,0.2)";
  ctx.beginPath(); ctx.ellipse(0, 42, 58, 10, 0, 0, Math.PI * 2); ctx.fill();

  // wheels
  ctx.fillStyle = "#1A1A20";
  ctx.beginPath(); ctx.ellipse(-46, 28, 16, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(46, 28, 16, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#94A3B8";
  ctx.beginPath(); ctx.arc(-46, 28, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(46, 28, 6, 0, Math.PI * 2); ctx.fill();

  // body
  ctx.fillStyle = paint;
  ctx.strokeStyle = "#0F2744";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-70, 22);
  ctx.lineTo(-52, -22);
  ctx.lineTo(52, -22);
  ctx.lineTo(70, 22);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // window
  ctx.fillStyle = "#BDE4F6";
  ctx.beginPath();
  ctx.moveTo(-40, -22);
  ctx.lineTo(-28, -48);
  ctx.lineTo(28, -48);
  ctx.lineTo(40, -22);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // bumper stripe (pattern, not color-only)
  ctx.fillStyle = "#FACC15";
  roundRect(-70, 8, 140, 16, 4); ctx.fill(); ctx.stroke();

  // door emblem — unique shape per color (not color alone)
  ctx.fillStyle = "#FFF8E7";
  ctx.strokeStyle = "#0F2744";
  ctx.lineWidth = 2;
  const emblem = save.color;
  ctx.save();
  ctx.translate(0, 2);
  if (emblem === "navy") {
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(8, 8); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (emblem === "yellow") {
    starPath(0, 0, 5, 10, 4); ctx.fill(); ctx.stroke();
  } else if (emblem === "red") {
    ctx.beginPath(); ctx.rect(-7, -7, 14, 14); ctx.fill(); ctx.stroke();
  } else if (emblem === "teal") {
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    // gold diamond
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(8, 0); ctx.lineTo(0, 9); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  // penguin
  ctx.fillStyle = "#1A1A20";
  ctx.beginPath(); ctx.arc(0, -58, 18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#FFF9F2";
  ctx.beginPath(); ctx.ellipse(0, -54, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#1A1A20";
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(-8, -57); ctx.quadraticCurveTo(-2, -63, 4, -57); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(3, -57); ctx.quadraticCurveTo(9, -63, 15, -57); ctx.stroke();
  ctx.fillStyle = "#F0A040";
  ctx.beginPath(); ctx.ellipse(0, -50, 5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#FFB4B0";
  ctx.beginPath(); ctx.arc(-10, -52, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(10, -52, 3, 0, Math.PI * 2); ctx.fill();

  drawHat(save.hat);
  ctx.restore();
}

function starPath(x, y, n, r, r2) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / n;
    const rad = i % 2 === 0 ? r : r2;
    const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawHat(hat) {
  ctx.save();
  ctx.translate(0, -74);
  ctx.strokeStyle = "#0F2744";
  ctx.lineWidth = 2;
  if (hat === "cap") {
    ctx.fillStyle = "#DC2626";
    ctx.beginPath(); ctx.ellipse(0, 4, 16, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 2, 12, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#FFF8E7";
    ctx.fillRect(-2, -8, 4, 10);
  } else if (hat === "party") {
    ctx.fillStyle = "#7C3AED";
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(12, 6); ctx.lineTo(-12, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#FACC15";
    ctx.beginPath(); ctx.arc(0, -16, 4, 0, Math.PI * 2); ctx.fill();
  } else if (hat === "bow") {
    ctx.fillStyle = "#DB2777";
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-2, -8); ctx.lineTo(-2, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(2, -8); ctx.lineTo(2, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (hat === "crown") {
    ctx.fillStyle = "#F5D76E";
    ctx.beginPath();
    ctx.moveTo(-14, 8); ctx.lineTo(-14, -2); ctx.lineTo(-6, 6); ctx.lineTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(14, -2); ctx.lineTo(14, 8);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawItem(obj, W, H) {
  if (obj.type === "gates") {
    const n = Math.min(NUM_LANES, (obj.labels && obj.labels.length) || NUM_LANES);
    for (let i = 0; i < n; i++) {
      const p = project(obj.dist, i);
      const W = window.innerWidth;
      const margin = Math.max(6, p.margin || 10);
      let w = Math.max(28, p.laneW * 0.86);
      // Keep the full sign inside the viewport on every size.
      const maxHalf = Math.max(12, Math.min(p.x - margin, W - margin - p.x));
      if (w / 2 > maxHalf) w = maxHalf * 2;
      const x = p.x, y = p.y;
      // Cap height so the sign stays below the speaker button and on screen.
      const hudClear = 76;
      const maxH = Math.max(48, y - hudClear);
      const h = Math.max(40, Math.min(maxH, w * 1.55, 130 * p.scale + 20));
      ctx.save();
      ctx.translate(x, y);
      const postW = Math.max(5, Math.min(8, w * 0.1));
      ctx.fillStyle = "#4B5563";
      ctx.fillRect(-w * 0.48, -h, postW, h);
      ctx.fillRect(w * 0.48 - postW, -h, postW, h);
      // sign — symbol lives on the cream face, not above it
      const signH = h * 0.82;
      ctx.fillStyle = "#FFF8E7";
      ctx.strokeStyle = "#1B2A4A";
      ctx.lineWidth = Math.max(2.5, Math.min(4, w * 0.06));
      roundRect(-w * 0.46, -h, w * 0.92, signH, Math.min(10, w * 0.12));
      ctx.fill(); ctx.stroke();
      const label = obj.labels[i];
      let fontPx = Math.max(18, Math.min(96, signH * 0.7, w * 0.72));
      ctx.fillStyle = "#1B2A4A";
      ctx.font = "700 " + fontPx + "px Andika, Nunito, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const tw = ctx.measureText(String(label)).width;
      const maxTw = w * 0.8;
      if (tw > maxTw && tw > 0) {
        fontPx = fontPx * (maxTw / tw);
        ctx.font = "700 " + fontPx + "px Andika, Nunito, sans-serif";
      }
      ctx.fillText(String(label), 0, -h + signH * 0.52);
      ctx.restore();
    }
    return;
  }
  const p = project(obj.dist, obj.lane);
  const s = p.scale;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (obj.type === "star") {
    const r = 14 * s + 8;
    ctx.fillStyle = "#FACC15";
    ctx.strokeStyle = "#1B2A4A";
    ctx.lineWidth = 2;
    starPath(0, -10, 5, r, r * 0.45);
    ctx.fill(); ctx.stroke();
  } else if (obj.type === "cone") {
    const sc = 18 * s + 10;
    ctx.fillStyle = "#EA580C";
    ctx.strokeStyle = "#1B2A4A";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -sc * 2.1);
    ctx.lineTo(sc * 0.85, 0);
    ctx.lineTo(-sc * 0.85, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // stripes (pattern, not color alone)
    ctx.fillStyle = "#FFF8E7";
    ctx.fillRect(-sc * 0.42, -sc * 0.7, sc * 0.84, sc * 0.22);
    ctx.fillRect(-sc * 0.28, -sc * 1.35, sc * 0.56, sc * 0.2);
    ctx.fillStyle = "#1B2A4A";
    ctx.beginPath(); ctx.ellipse(0, 2, sc * 0.7, 5, 0, 0, Math.PI * 2); ctx.fill();
  } else if (obj.type === "puddle") {
    const sc = 20 * s + 14;
    ctx.fillStyle = "#3B82F6";
    ctx.strokeStyle = "#1B2A4A";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, sc, sc * 0.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // ripple marks so it's not color-only
    ctx.strokeStyle = "#DBEAFE";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, sc * 0.55, sc * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#1B2A4A";
    ctx.font = "700 " + Math.max(12, 16 * s) + "px Andika, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("splash", 0, 4);
  }
  ctx.restore();
}

function drawSparkles(W, H, dt) {
  const next = [];
  for (let i = 0; i < sparkles.length; i++) {
    const sp = sparkles[i];
    sp.t += dt;
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    if (sp.t < sp.life) next.push(sp);
    const a = 1 - sp.t / sp.life;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "#FACC15";
    ctx.strokeStyle = "#1B2A4A";
    ctx.lineWidth = 1.5;
    ctx.translate(sp.x * W, sp.y * H);
    if (sp.shape === 0) { starPath(0, 0, 5, 8, 4); ctx.fill(); ctx.stroke(); }
    else if (sp.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    else { ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8); }
    ctx.restore();
  }
  sparkles = next;
}

function frame(ts) {
  raf = requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  if (dt > 0.05) dt = 0.05;
  const W = window.innerWidth, H = window.innerHeight;

  if (running && !paused && screen === "play") {
    if (slowT > 0) {
      slowT -= dt;
      speedMul = 0.4;
      if (slowT <= 0) speedMul = 1;
    }
    if (wobble > 0) wobble = Math.max(0, wobble - dt);
    const spd = BASE_SPEED * speedMul;
    cam += spd * dt;
    laneX += (lane - laneX) * Math.min(1, dt * 10);

    if (mode === "free") {
      freeLeft -= dt;
      if (freeLeft <= 0) beginGates();
    }

    const carPlane = NEAR + 2;
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i];
      if (o.taken) continue;
      o.dist -= spd * dt;
      if (o.type === "gates" && !o.taken && o.dist <= carPlane) {
        o.taken = true;
        // Use the commanded lane so a late tap still counts while the car is sliding.
        resolveGate(Math.max(0, Math.min(NUM_LANES - 1, lane)));
      } else if (o.type === "star" && !o.taken && o.dist <= carPlane + 2 && o.lane === Math.round(laneX)) {
        o.taken = true;
        sfx("star");
        awardStar();
        burstSparkles();
      } else if ((o.type === "cone" || o.type === "puddle") && !o.taken && o.dist <= carPlane + 1.5 && o.lane === Math.round(laneX)) {
        o.taken = true;
        sfx("boing");
        wobble = 0.55;
        slowT = 0.8;
        showToast("Boing!", 700);
      }
    }
    objects = objects.filter((o) => o.dist > -8 && !o.taken || (o.type === "gates" && o.dist > -8));
    objects = objects.filter((o) => o.dist > -8);
  }

  drawRoad(W, H);
  const sorted = objects.slice().sort((a, b) => b.dist - a.dist);
  for (let i = 0; i < sorted.length; i++) drawItem(sorted[i], W, H);
  if (screen === "play" || screen === "start") {
    // still paint the road behind start? start has its own screen overlay. During play draw car.
  }
  if (screen === "play") {
    drawCar(W, H);
    drawSparkles(W, H, dt);
  } else {
    // idle background road
    drawCar(W, H);
  }
}

/* ---------- screens ---------- */
function showScreen(name) {
  screen = name;
  $("screenStart").hidden = name !== "start";
  $("screenGarage").hidden = name !== "garage";
  $("screenGrown").hidden = name !== "grown";
  hud.classList.toggle("playing", name === "play");
  if (name !== "play") hidePrompt();
}

function play() {
  // Unlock speech first, in this same tap, before starting Web Audio.
  voice.unlock();
  const c = audioCtx();
  if (c && c.resume) c.resume();
  showScreen("play");
  running = true;
  paused = false;
  lastTs = 0;
  lane = LANE_MID; laneX = LANE_MID;
  objects = []; sparkles = [];
  speedMul = 1; slowT = 0; wobble = 0;
  setStarsUi();
  beginFree();
}

function openGarage() {
  renderGarage();
  showScreen("garage");
}

function renderGarage() {
  $("garageStars").textContent = "⭐ " + save.stars + " stars";
  const next = Save.nextReward(save.stars);
  $("garageNext").textContent = next
    ? (next.cost - save.stars) + " more star" + (next.cost - save.stars === 1 ? "" : "s") + " unlocks: " + next.name + "."
    : "Every garage prize is unlocked. Nice driving!";
  const have = Save.unlockedIds(save.stars);
  const cg = $("colorGrid"); cg.innerHTML = "";
  Save.CAR_COLORS.forEach((c) => {
    const on = have.indexOf(c.id) >= 0;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pick" + (on ? "" : " locked");
    b.setAttribute("aria-pressed", save.color === c.id ? "true" : "false");
    b.innerHTML = '<div class="swatch ' + c.id + '"></div>' + c.name + (on ? "" : "<div class='legend'>⭐ " + c.cost + "</div>");
    if (on) b.onclick = () => { save.color = c.id; Save.writeSave(save); renderGarage(); };
    cg.appendChild(b);
  });
  const hg = $("hatGrid"); hg.innerHTML = "";
  Save.CAR_HATS.forEach((h) => {
    const on = have.indexOf("hat:" + h.id) >= 0;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pick" + (on ? "" : " locked");
    b.setAttribute("aria-pressed", save.hat === h.id ? "true" : "false");
    b.textContent = h.name + (on ? "" : "  (⭐ " + h.cost + ")");
    if (on) b.onclick = () => { save.hat = h.id; Save.writeSave(save); renderGarage(); };
    hg.appendChild(b);
  });
}

function cellHtml(label, status) {
  const mark = status === "mastered" ? "✓ " : status === "learning" ? "○ " : status === "practice" ? "▭ " : "· ";
  return '<div class="cell ' + status + '">' + mark + label + "</div>";
}

function renderGrown() {
  const sp = $("strandPanel");
  const rows = [
    ["numbers", "Numbers", 3, ["1–5", "1–10", "1–20"]],
    ["letters", "Letters", 3, ["A–Z", "a–z", "Match big & little"]],
    ["adding", "Adding", 3, ["Sums to 5, with pictures", "Sums to 10, with pictures", "Sums to 10, numbers only"]]
  ];
  let html = "<h2>Strands</h2>";
  rows.forEach((r) => {
    const st = save.strands[r[0]];
    const acc = Adapt.accuracy(st.recent);
    const accT = acc == null ? "no recent answers yet" : Math.round(acc * 100) + "% of the last " + st.recent.length;
    const locked = r[0] === "adding" && !Adapt.isAddingUnlocked(save);
    html += '<div class="tog"><input type="checkbox" id="en-' + r[0] + '"' + (st.enabled ? " checked" : "") + (locked ? " disabled" : "") + ' data-strand="' + r[0] + '">';
    html += "<label for='en-" + r[0] + "'>" + r[1] + (locked ? " (unlocks after numbers 1–10 are solid)" : "") + "</label>";
    html += '<select class="level" data-strand="' + r[0] + '"' + (locked ? " disabled" : "") + ">";
    for (let i = 1; i <= 3; i++) html += '<option value="' + i + '"' + (st.level === i ? " selected" : "") + ">Level " + i + " — " + r[3][i - 1] + "</option>";
    html += "</select></div>";
    html += '<p class="legend">Now: Level ' + st.level + " · Accuracy: " + accT + "</p>";
  });
  sp.innerHTML = html;
  sp.querySelectorAll("input[type=checkbox]").forEach((el) => {
    el.onchange = () => {
      const k = el.getAttribute("data-strand");
      save.strands[k].enabled = el.checked;
      if (k === "adding" && el.checked) save.strands.adding.unlocked = true;
      // keep at least one strand
      if (!Adapt.enabledStrands(save).length) {
        el.checked = true;
        save.strands[k].enabled = true;
      }
      Save.writeSave(save);
      renderGrown();
    };
  });
  sp.querySelectorAll("select.level").forEach((el) => {
    el.onchange = () => {
      const k = el.getAttribute("data-strand");
      save.strands[k].level = Adapt.clampLevel(el.value, 3);
      save.strands[k].recent = [];
      if (k === "adding") save.strands.adding.unlocked = true;
      Save.writeSave(save);
      renderGrown();
    };
  });

  const fillGrid = (el, ids) => {
    el.innerHTML = ids.map((id) => {
      const sid = String(id);
      const strand = /[A-Za-z]/.test(sid) && sid.indexOf("+") < 0 ? save.strands.letters
        : sid.indexOf("+") >= 0 ? save.strands.adding : save.strands.numbers;
      return cellHtml(sid, Adapt.itemStatus(Adapt.getItem(strand, sid)));
    }).join("");
  };
  fillGrid($("gridNums"), [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20]);
  fillGrid($("gridUpper"), Adapt.LETTERS_UPPER);
  fillGrid($("gridLower"), Adapt.LETTERS_LOWER);

  const unlocked = Adapt.isAddingUnlocked(save);
  $("addStatus").textContent = unlocked
    ? "Adding is unlocked. Picture sums first, then numbers only."
    : "Adding unlocks when numbers 1–10 are solid (at least eight of those numbers are in good shape, and the numbers strand is at level 2 or higher).";
  const facts = Adapt.ADD_FACTS_10.map((f) => f.id);
  fillGrid($("gridAdd"), facts);

  $("codeBox").textContent = Save.encodeSave(save);
  $("copyMsg").textContent = "";
  $("codeIn").value = "";
  $("codePreview").innerHTML = "";
}

function openGrown() {
  renderGrown();
  showScreen("grown");
}

function startHold(btn) {
  clearInterval(holdTimer);
  holdStartAt = Date.now();
  btn.style.boxShadow = "inset 0 0 0 2px #1B2A4A";
  holdTimer = setInterval(() => {
    const pct = Math.min(100, ((Date.now() - holdStartAt) / 2000) * 100);
    btn.textContent = pct >= 100 ? "🔒 Grown-ups" : "🔒 Hold… " + Math.round(pct) + "%";
    if (pct >= 100) {
      clearInterval(holdTimer);
      btn.style.boxShadow = "";
      btn.textContent = btn.id === "grownHold" ? "🔒 Grown-ups" : "🔒 Grown-ups (hold)";
      openGrown();
    }
  }, 50);
}
function endHold(btn) {
  clearInterval(holdTimer);
  btn.style.boxShadow = "";
  btn.textContent = btn.id === "grownHold" ? "🔒 Grown-ups" : "🔒 Grown-ups (hold)";
}

$("btnPlay").addEventListener("click", play);
$("btnGarage").addEventListener("click", openGarage);
$("btnGaragePlay").addEventListener("click", openGarage);
$("garageBack").addEventListener("click", () => {
  if (running) showScreen("play"); else showScreen("start");
});
$("grownBack").addEventListener("click", () => {
  if (running) showScreen("play"); else showScreen("start");
});
["btnGrownStart", "grownHold"].forEach((id) => {
  const b = $(id);
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); startHold(b); });
  b.addEventListener("pointerup", () => endHold(b));
  b.addEventListener("pointerleave", () => endHold(b));
  b.addEventListener("pointercancel", () => endHold(b));
  b.addEventListener("contextmenu", (e) => e.preventDefault());
});

$("btnCopy").addEventListener("click", () => {
  const code = $("codeBox").textContent;
  const done = () => { $("copyMsg").textContent = "Copied!"; };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(done, done);
    } else done();
  } catch (e) { done(); }
});
$("btnCheck").addEventListener("click", () => {
  const r = Save.decodeCode($("codeIn").value);
  const box = $("codePreview");
  if (!r.save) {
    box.innerHTML = '<div class="warn">⚠️ ' + r.error + "</div>";
    return;
  }
  box.innerHTML = '<div class="warn"><div>🔎 ' + Save.codeSummary(r.save) +
    "</div><p>Loading this replaces the progress on this device (now ⭐ " + save.stars +
    ").</p><button type='button' class='pill' id='btnLoadYes'>✓ Yes, load this code</button> " +
    "<button type='button' class='pill' id='btnLoadNo'>Cancel</button></div>";
  $("btnLoadYes").onclick = () => {
    save = r.save;
    Save.writeSave(save);
    setStarsUi();
    renderGrown();
    showToast("Progress loaded! 🎉", 1600);
  };
  $("btnLoadNo").onclick = () => { box.innerHTML = ""; };
});

/* ---------- boot ---------- */
function boot() {
  document.documentElement.setAttribute("data-booted", "1");
  document.documentElement.setAttribute("data-search", location.search || "(empty)");
  resize();
  setStarsUi();
  showScreen("start");
  raf = requestAnimationFrame(frame);
  if (/[?&]test=1/.test(location.search) || /[?&]shot=/.test(location.search) || /[?&]autorun=/.test(location.search) || /[?&]speechtest=1/.test(location.search)) {
    document.documentElement.setAttribute("data-hook", "1");
    window.__NDASH__ = {
      play, getSave: () => save, setSave: (s) => { save = Save.normalizeSave(s); Save.writeSave(save); setStarsUi(); },
      write: () => Save.writeSave(save),
      load: () => { save = Save.loadSave(); setStarsUi(); return save; },
      encode: () => Save.encodeSave(save),
      decode: (c) => Save.decodeCode(c),
      openGrown, openGarage, showScreen,
      beginGates, beginFree,
      setLane, getLane: () => lane,
      forceRound: (spec) => { if (screen !== "play") play(); beginGates(spec); },
      state: () => ({ screen, running, mode, lane, stars: save.stars, round, save }),
      voice,
      Adapt, Save
    };
    const params = new URLSearchParams(location.search);
    const shot = params.get("shot");
    const autorun = params.get("autorun");
    const report = function (obj) {
      let el = document.getElementById("test-results");
      if (!el) { el = document.createElement("pre"); el.id = "test-results"; document.body.appendChild(el); }
      el.textContent = JSON.stringify(obj);
    };
    try {
      if (shot === "gate") {
        play();
        objects = [];
        beginGates({ strand: "numbers", item: "7" });
        objects.forEach((o) => { if (o.type === "gates") o.dist = 42; });
        lastTs = 0;
        frame(16);
      } else if (shot === "grown") {
        save.stars = 25;
        save.strands.numbers.level = 2;
        save.strands.numbers.recent = [1, 1, 1, 1, 0, 1, 1, 1, 1, 1];
        save.strands.numbers.items["1"] = { box: 4, seen: 5, correct: 5 };
        save.strands.numbers.items["7"] = { box: 1, seen: 2, correct: 0 };
        save.strands.letters.items["A"] = { box: 3, seen: 3, correct: 3 };
        save.strands.letters.items["b"] = { box: 2, seen: 2, correct: 1 };
        openGrown();
      } else if (shot === "start") {
        showScreen("start");
      }
      if (params.get("speechtest") === "1") {
        const calls = [];
        const synth = window.speechSynthesis;
        if (synth && synth.speak) {
          const orig = synth.speak.bind(synth);
          synth.speak = function (u) {
            calls.push({
              text: String(u && u.text || ""),
              rate: u && u.rate,
              lang: u && u.lang,
              hasVoice: !!(u && u.voice)
            });
            return orig(u);
          };
        }
        play();
        const afterPlay = calls.slice();
        beginGates({ strand: "numbers", item: "4" });
        const afterGates = calls.slice();
        if (hearBtn) hearBtn.click();
        const afterReplay = calls.slice();
        const promptCount = calls.filter((c) => /Find the 4/.test(c.text)).length;
        report({
          ok: afterPlay.length > 0 && promptCount >= 2,
          primedInPlay: afterPlay.some((c) => String(c.text).length > 0),
          primeText: afterPlay.map((c) => c.text),
          promptSpoken: promptCount >= 1,
          replayed: promptCount >= 2,
          assignedVoice: calls.some((c) => c.hasVoice),
          afterPlay: afterPlay,
          afterGates: afterGates,
          afterReplay: afterReplay,
          err: document.documentElement.getAttribute("data-err")
        });
      }
      if (autorun === "1") {
        play();
        beginGates({ strand: "numbers", item: "3" });
        const r1 = window.__NDASH__.state().round;
        setLane(r1.correctLane);
        objects.forEach((o) => { if (o.type === "gates") o.dist = NEAR + 1; });
        lastTs = 1000;
        frame(1160);
        const starsAfter1 = save.stars;
        beginGates({ strand: "letters", item: "B" });
        const r2 = window.__NDASH__.state().round;
        setLane(r2.correctLane);
        objects.forEach((o) => { if (o.type === "gates") o.dist = NEAR + 1; });
        lastTs = 2000;
        frame(2160);
        const code2 = Save.encodeSave(save);
        const back = Save.decodeCode(code2);
        // persist + reload-like
        Save.writeSave(save);
        const loaded = Save.normalizeSave(JSON.parse(JSON.stringify(save)));
        report({
          ok: true,
          stars: save.stars,
          starsGrew: save.stars > 0,
          screen: screen,
          codeOk: !!(back.save && back.save.stars === save.stars),
          loadOk: loaded.stars === save.stars,
          hadRound: !!(r1 && r1.labels && r1.labels.length === 5),
          round2: !!(r2 && r2.labels && r2.labels.length === 5),
          correct1: r1 && r1.correctLane,
          labels1: r1 && r1.labels
        });
      }
    } catch (err) {
      report({ ok: false, error: String(err && err.stack || err) });
    }
  }
}
boot();
