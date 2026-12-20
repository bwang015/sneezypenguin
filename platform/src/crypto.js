const encoder = new TextEncoder();

export function bytesToB64(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary);
}

export function b64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function bytesToB64Url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function b64UrlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  return b64ToBytes(padded);
}

export async function sha256Bytes(data) {
  const buf = typeof data === "string" ? encoder.encode(data) : data;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
}

export async function timingSafeEqualBytes(a, b) {
  const left = await sha256Bytes(a);
  const right = await sha256Bytes(b);
  if (crypto.subtle.timingSafeEqual) {
    return crypto.subtle.timingSafeEqual(left, right);
  }
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

export async function hmacSha256(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return new Uint8Array(sig);
}

export function bytesToHex(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let hex = "";
  for (let i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, "0");
  return hex;
}

export async function hmacSha256Hex(secret, message) {
  return bytesToHex(await hmacSha256(secret, message));
}

export function webhookSignaturePayload(timestamp, body) {
  return `${timestamp}.${body}`;
}

export async function pbkdf2Sha256(passphrase, salt, iterations, length = 32) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

export function parsePassphraseHash(stored) {
  if (typeof stored !== "string") return null;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return null;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1) return null;
  try {
    return {
      iterations,
      salt: b64ToBytes(parts[2]),
      hash: b64ToBytes(parts[3])
    };
  } catch {
    return null;
  }
}

export async function hashPassphrase(passphrase, iterations = 100000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2Sha256(passphrase, salt, iterations, 32);
  return `pbkdf2_sha256$${iterations}$${bytesToB64(salt)}$${bytesToB64(hash)}`;
}

export async function verifyPassphrase(passphrase, stored) {
  const parsed = parsePassphraseHash(stored);
  if (!parsed) {
    const dummySalt = new Uint8Array(16);
    await pbkdf2Sha256(passphrase || "", dummySalt, 1000, 32);
    return false;
  }
  const derived = await pbkdf2Sha256(passphrase, parsed.salt, parsed.iterations, parsed.hash.length);
  return timingSafeEqualBytes(derived, parsed.hash);
}

export async function signSession(payload, secret) {
  const body = bytesToB64Url(encoder.encode(JSON.stringify(payload)));
  const sig = bytesToB64Url(await hmacSha256(secret, body));
  return `${body}.${sig}`;
}

export async function verifySession(token, secret) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const dot = token.lastIndexOf(".");
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!body || !sig) return null;
  const expected = bytesToB64Url(await hmacSha256(secret, body));
  const ok = await timingSafeEqualBytes(encoder.encode(sig), encoder.encode(expected));
  if (!ok) return null;
  try {
    const json = new TextDecoder().decode(b64UrlToBytes(body));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function hashIp(ip, secret) {
  return bytesToB64Url(await hmacSha256(secret, `ip:${ip || "unknown"}`));
}
