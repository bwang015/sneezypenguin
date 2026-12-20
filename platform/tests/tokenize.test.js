import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applySightTargets,
  mergeSightTargets,
  normalizeSightTargets,
  tokenizePage
} from "../src/tokenize.js";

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
    assert.equal(tokens[0].is_sight_target, 0);
  });

  it("marks sight targets case-insensitively and ignores punctuation", () => {
    const parsed = normalizeSightTargets(["The", "CAT", "the"]);
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.targets, ["the", "cat"]);
    const tokens = applySightTargets(tokenizePage("The cat sat."), parsed.targets);
    assert.equal(tokens.find((t) => t.token === "The").is_sight_target, 1);
    assert.equal(tokens.find((t) => t.token === "cat").is_sight_target, 1);
    assert.equal(tokens.find((t) => t.token === "sat").is_sight_target, 0);
    assert.equal(tokens.find((t) => t.token === ".").is_sight_target, 0);
    assert.deepEqual(mergeSightTargets(["I"], ["see", "i"]), ["i", "see"]);
  });

  it("rejects invalid sight_targets values", () => {
    assert.equal(normalizeSightTargets("the").ok, false);
    assert.equal(normalizeSightTargets([1]).ok, false);
    assert.equal(normalizeSightTargets([""]).ok, false);
    assert.equal(normalizeSightTargets(["the cat"]).ok, false);
  });
});
