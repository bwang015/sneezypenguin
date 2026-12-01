// Node unit tests for adaptive level changes and item weighting.
import * as A from "./adaptive.js";

let fails = 0;
function eq(a, b, msg) {
  if (a !== b) { console.error("FAIL", msg, "got", a, "expected", b); fails++; }
  else console.log("ok", msg);
}
function ok(c, msg) { eq(!!c, true, msg); }

// Level up at 80% of last 10
let st = A.defaultStrand(1);
for (let i = 0; i < 8; i++) st = A.recordAnswer(st, "1", true);
for (let i = 0; i < 2; i++) st = A.recordAnswer(st, "2", false);
eq(st.level, 2, "8/10 correct levels up from 1 to 2");
eq(st.recent.length, 0, "recent window resets after level change");

// Stay put at 70%
st = A.defaultStrand(2);
for (let i = 0; i < 7; i++) st = A.recordAnswer(st, "3", true);
for (let i = 0; i < 3; i++) st = A.recordAnswer(st, "4", false);
eq(st.level, 2, "7/10 does not level up or down");
eq(st.recent.length, 10, "window kept when level stays");

// Step down under 40%
st = A.defaultStrand(2);
for (let i = 0; i < 3; i++) st = A.recordAnswer(st, "5", true);
for (let i = 0; i < 7; i++) st = A.recordAnswer(st, "6", false);
eq(st.level, 1, "3/10 correct steps down from 2 to 1");

// Do not go below 1
st = A.defaultStrand(1);
for (let i = 0; i < 10; i++) st = A.recordAnswer(st, "1", false);
eq(st.level, 1, "does not step below level 1");

// Do not go above 3
st = A.defaultStrand(3);
for (let i = 0; i < 10; i++) st = A.recordAnswer(st, "20", true);
eq(st.level, 3, "does not go past level 3");

// Missed items weigh more than mastered
const miss = { box: 1, seen: 2, correct: 0 };
const master = { box: 5, seen: 8, correct: 8 };
ok(A.itemWeight(miss) > A.itemWeight(master), "practice items weighted above mastered");

// pickItem favors misses
st = A.defaultStrand(1);
st = A.recordAnswer(st, "1", false);
let hits = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
let rngI = 0;
const seq = [];
for (let i = 0; i < 500; i++) seq.push((i * 17 % 1000) / 1000);
let k = 0;
const rng = () => seq[k++ % seq.length];
for (let i = 0; i < 200; i++) {
  const p = A.pickItem(st, [1, 2, 3, 4, 5], rng);
  hits[p] = (hits[p] || 0) + 1;
}
ok(hits["1"] > hits["2"], "missed '1' is picked more often than unseen '2' (usually)");

// Adding unlocks after solid 1-10 and numbers level 2
const save = {
  strands: {
    numbers: A.defaultStrand(2),
    letters: A.defaultStrand(1),
    adding: Object.assign(A.defaultStrand(1), { unlocked: false, enabled: true })
  }
};
eq(A.isAddingUnlocked(save), false, "not unlocked without solid 1-10");
for (let n = 1; n <= 8; n++) save.strands.numbers.items[String(n)] = { box: 2, seen: 2, correct: 2 };
ok(A.isAddingUnlocked(save), "unlocked once 8 of 1-10 are solid and level is 2");

// tricky decoys at numbers L3 include 12 vs 21
const d = A.pickDecoys("numbers", 3, 12, A.numbersPool(3), () => 0.1);
ok(d.indexOf("21") >= 0 || d.indexOf(21) >= 0, "12 gets 21 as a decoy at level 3");
eq(d.length, 4, "level 3 numbers get 4 decoys by default");

// small pool 1-5 still yields 5 distinct choices (1 correct + 4 decoys)
const dSmall = A.pickDecoys("numbers", 1, 3, A.numbersPool(1), () => 0.3);
eq(dSmall.length, 4, "level 1 numbers (pool 1-5) get 4 decoys");
eq(dSmall.indexOf("3") < 0, true, "decoys exclude the correct number");
eq(new Set(dSmall).size, 4, "4 unique decoys from the small pool");
ok(["1","2","4","5"].every((x) => dSmall.indexOf(x) >= 0), "small pool uses the other four numbers");

const dLet = A.pickDecoys("letters", 3, "b", A.lettersPool(3), () => 0.2);
eq(dLet.length, 4, "letters get 4 decoys");
ok(["d","p","q"].some((c) => dLet.indexOf(c) >= 0), "b includes a b/d/p/q decoy");
eq(dLet.indexOf("b") < 0, true, "letter decoys exclude the correct letter");

if (fails) {
  console.error(fails + " failed");
  process.exit(1);
}
console.log("ALL ADAPTIVE TESTS PASSED");
