import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassphrase,
  signSession,
  verifyPassphrase,
  verifySession
} from "../src/crypto.js";

describe("PBKDF2 and session cookies", () => {
  it("hashes and verifies a passphrase in the required format", async () => {
    const stored = await hashPassphrase("correct horse", 1000);
    assert.match(stored, /^pbkdf2_sha256\$1000\$[^$]+\$[^$]+$/);
    assert.equal(await verifyPassphrase("correct horse", stored), true);
    assert.equal(await verifyPassphrase("wrong horse", stored), false);
  });

  it("signs and verifies an HMAC session token", async () => {
    const secret = "unit-test-secret";
    const token = await signSession({ role: "reader", v: "1", iat: 1, exp: 9999999999 }, secret);
    const payload = await verifySession(token, secret);
    assert.equal(payload.role, "reader");
    assert.equal(await verifySession(token, "other-secret"), null);
    assert.equal(await verifySession(token.slice(0, -2) + "xx", secret), null);
  });
});
