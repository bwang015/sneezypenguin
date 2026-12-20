#!/usr/bin/env node
import { hashPassphrase } from "../src/crypto.js";

const iterations = Number(process.env.PBKDF2_ITERATIONS || 100000);
const passphrase = process.argv[2];
if (!passphrase) {
  console.error("Usage: npm run hash-passphrase -- \"the-passphrase\"");
  process.exit(1);
}
const hash = await hashPassphrase(passphrase, iterations);
console.log(hash);
