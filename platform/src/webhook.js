import { hmacSha256Hex, webhookSignaturePayload } from "./crypto.js";

export const WEBHOOK_EVENT = "read_session.submitted";

export function webhookConfigured(env) {
  return Boolean(env && env.BOOK_GEN_WEBHOOK_URL && env.BOOK_GEN_WEBHOOK_SECRET);
}

export async function signWebhook({ secret, timestamp, body }) {
  const hex = await hmacSha256Hex(secret, webhookSignaturePayload(timestamp, body));
  return `sha256=${hex}`;
}

export async function verifyWebhookSignature({ secret, timestamp, body, signatureHeader }) {
  if (!secret || !timestamp || typeof body !== "string" || typeof signatureHeader !== "string") {
    return false;
  }
  const expected = await signWebhook({ secret, timestamp, body });
  if (expected.length !== signatureHeader.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ signatureHeader.charCodeAt(i);
  }
  return diff === 0;
}

export async function deliverWebhook({ url, secret, timestamp, idempotencyKey, body }) {
  const signature = await signWebhook({ secret, timestamp, body });
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SP-Signature": signature,
      "X-SP-Timestamp": String(timestamp),
      "X-SP-Idempotency-Key": idempotencyKey
    },
    body
  });
  return {
    ok: response.ok,
    status: response.status
  };
}
