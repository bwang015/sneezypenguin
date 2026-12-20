import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tokenizePage } from "../src/tokenize.js";

describe("page tokenizer", () => {
  it("splits words and punctuation and stores full sentence text", () => {
    const tokens = tokenizePage("The cat sat. A dog ran!");
    const words = tokens.filter((t) => t.kind === "word").map((t) => t.token);
    assert.deepEqual(words, ["The", "cat", "sat", "A", "dog", "ran"]);
    assert.equal(tokens[0].sentence_index, 0);
    assert.equal(tokens[0].sentence_text, "The cat sat.");
    const dog = tokens.find((t) => t.token === "dog");
    assert.equal(dog.sentence_index, 1);
    assert.equal(dog.sentence_text, "A dog ran!");
    assert.ok(tokens.some((t) => t.kind === "punct" && t.token === "."));
  });
});
