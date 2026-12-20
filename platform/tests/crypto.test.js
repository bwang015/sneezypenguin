import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassphrase,
  hmacSha256Hex,
  signSession,
  verifyPassphrase,
  verifySession
} from "../src/crypto.js";
import { signWebhook, verifyWebhookSignature } from "../src/webhook.js";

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

  it("signs webhook bodies with HMAC-SHA256 hex", async () => {
    const secret = "webhook-secret";
    const timestamp = "1710000000";
    const body = "{\"event\":\"read_session.submitted\"}";
    const signature = await signWebhook({ secret, timestamp, body });
    assert.match(signature, /^t=1710000000,v1=[0-9a-f]{64}$/);
    assert.equal(await verifyWebhookSignature({ secret, timestamp, body, signatureHeader: signature }), true);
    assert.equal(await verifyWebhookSignature({ secret, timestamp, body, signatureHeader: "sha256=00" }), false);
    assert.equal(await verifyWebhookSignature({ secret, timestamp, body, signatureHeader: "t=1710000000,v1=00" }), false);
    const hex = await hmacSha256Hex(secret, `${timestamp}.${body}`);
    assert.equal(signature, `t=${timestamp},v1=${hex}`);
  });
});
