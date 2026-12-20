const TOKEN_RE = /[A-Za-z]+(?:'[A-Za-z]+)?|\d+|[^\sA-Za-z0-9]/g;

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
