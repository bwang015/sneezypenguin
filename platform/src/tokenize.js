const TOKEN_RE = /[A-Za-z]+(?:'[A-Za-z]+)?|\d+|[^\sA-Za-z0-9]/g;
const SIGHT_WORD_RE = /^[A-Za-z]+(?:'[A-Za-z]+)?$|^\d+$/;
const MAX_SIGHT_TARGETS = 200;
const MAX_SIGHT_WORD_LEN = 40;

export function splitSentences(text) {
  const trimmed = String(text || "").replace(/\s+/g, " ").trim();
  if (!trimmed) return [];
  return trimmed.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
}

export function tokenizePage(text) {
  const sentences = splitSentences(text);
  const tokens = [];
  let wordIndex = 0;
  sentences.forEach((sentenceText, sentenceIndex) => {
    const matches = sentenceText.match(TOKEN_RE) || [];
    for (const token of matches) {
      const kind = /^[A-Za-z0-9]/.test(token) ? "word" : "punct";
      tokens.push({
        word_index: wordIndex,
        token,
        kind,
        sentence_index: sentenceIndex,
        sentence_text: sentenceText,
        is_sight_target: 0
      });
      wordIndex += 1;
    }
  });
  return tokens;
}

export function normalizeSightTargets(value) {
  if (value == null) return { ok: true, targets: [] };
  if (!Array.isArray(value)) {
    return { ok: false, error: "sight_targets must be an array of words" };
  }
  if (value.length > MAX_SIGHT_TARGETS) {
    return { ok: false, error: "sight_targets has too many words" };
  }
  const targets = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string") {
      return { ok: false, error: "sight_targets must be an array of words" };
    }
    const word = item.trim();
    if (!word) {
      return { ok: false, error: "sight_targets must be an array of words" };
    }
    if (word.length > MAX_SIGHT_WORD_LEN || !SIGHT_WORD_RE.test(word)) {
      return { ok: false, error: "sight_targets must be an array of words" };
    }
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push(key);
  }
  return { ok: true, targets };
}

export function applySightTargets(tokens, targets) {
  const set = new Set((targets || []).map((word) => String(word).toLowerCase()));
  return (tokens || []).map((token) => ({
    ...token,
    is_sight_target: token.kind === "word" && set.has(String(token.token).toLowerCase()) ? 1 : 0
  }));
}

export function mergeSightTargets(...lists) {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    for (const word of list || []) {
      const key = String(word).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(key);
    }
  }
  return merged;
}
