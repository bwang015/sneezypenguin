import { hmacSha256Hex, webhookSignaturePayload } from "./crypto.js";

export const WEBHOOK_EVENT = "read_session.submitted";

export function webhookConfigured(env) {
  return Boolean(env && env.BOOK_GEN_WEBHOOK_URL && env.BOOK_GEN_WEBHOOK_SECRET);
}

export function webhookUnixSeconds(now = Date.now()) {
  return String(Math.floor(Number(now) / 1000));
}

function normalizeWebhookTimestamp(timestamp) {
  if (timestamp == null || timestamp === "") return webhookUnixSeconds();
  const raw = String(timestamp);
  if (/^\d{13,}$/.test(raw)) return webhookUnixSeconds(Number(raw));
  return raw;
}

function parseSignatureHeader(signatureHeader) {
  if (typeof signatureHeader !== "string") return null;
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(signatureHeader.trim());
  if (!match) return null;
  return { timestamp: match[1], hex: match[2] };
}

export async function signWebhook({ secret, timestamp, body }) {
  const unixSeconds = normalizeWebhookTimestamp(timestamp);
  const hex = await hmacSha256Hex(secret, webhookSignaturePayload(unixSeconds, body));
  return `t=${unixSeconds},v1=${hex}`;
}

export async function verifyWebhookSignature({ secret, timestamp, body, signatureHeader }) {
  if (!secret || typeof body !== "string" || typeof signatureHeader !== "string") {
    return false;
  }
  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) return false;
  if (timestamp != null && timestamp !== "" && normalizeWebhookTimestamp(timestamp) !== parsed.timestamp) {
    return false;
  }
  const expected = await signWebhook({ secret, timestamp: parsed.timestamp, body });
  if (expected.length !== signatureHeader.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ signatureHeader.charCodeAt(i);
  }
  return diff === 0;
}

export async function deliverWebhook({ url, secret, timestamp, idempotencyKey, body }) {
  const unixSeconds = normalizeWebhookTimestamp(timestamp == null ? webhookUnixSeconds() : timestamp);
  const signature = await signWebhook({ secret, timestamp: unixSeconds, body });
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SP-Signature": signature,
      "X-SP-Timestamp": unixSeconds,
      "X-SP-Idempotency-Key": idempotencyKey
    },
    body
  });
  return {
    ok: response.ok,
    status: response.status
  };
}
