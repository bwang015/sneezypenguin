import { hashIp, signSession, verifyPassphrase, verifySession } from "./crypto.js";
import {
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  clientIp,
  jsonResponse,
  nowIso,
  parseCookies,
  readJson
} from "./http.js";

export const PUBLIC_SITE_ORIGIN = "https://sneezypenguin.com";
export const CORS_PATHS = new Set([
  "/api/capy/sight-words",
  "/api/wp/auth",
  "/api/wp/deck",
  "/api/wp/progress"
]);

const WORD_RE = /^[a-z]+(?:[ '\-][a-z]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RATINGS = new Set(["got_it", "shaky", "missed", "read_tap", "listen_replay"]);
const COUNTERS = ["got_it_count", "shaky_count", "missed_count", "read_taps", "listen_replays"];
const DELTAS = {
  got_it_count: "got_it_delta",
  shaky_count: "shaky_delta",
  missed_count: "missed_delta",
  read_taps: "read_taps_delta",
  listen_replays: "listen_replays_delta"
};

export function isCorsApiPath(path) {
  return CORS_PATHS.has(path);
}

export function corsAllowOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (origin === PUBLIC_SITE_ORIGIN) return origin;
  if (env && env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN) return origin;
  return PUBLIC_SITE_ORIGIN;
}

export function corsHeaders(request, env, extra = {}) {
  return {
    "Access-Control-Allow-Origin": corsAllowOrigin(request, env),
    Vary: "Origin",
    ...extra
  };
}

export function withCors(request, env, response) {
  const headers = new Headers(response.headers);
  const extra = corsHeaders(request, env);
  headers.set("Access-Control-Allow-Origin", extra["Access-Control-Allow-Origin"]);
  headers.set("Vary", extra.Vary);
  return new Response(response.body, { status: response.status, headers });
}

export function corsPreflight(request, env) {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(request, env, {
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400"
    })
  });
}

export function corsOriginAllowed(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  if (origin === PUBLIC_SITE_ORIGIN) return true;
  if (env && env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN) return true;
  try {
    const originUrl = new URL(origin);
    if (originUrl.hostname === "localhost" || originUrl.hostname === "127.0.0.1") return true;
    if (origin === new URL(request.url).origin) return true;
  } catch {
    return false;
  }
  return false;
}

function corsJson(request, env, data, status = 200, extraHeaders = {}) {
  return jsonResponse(data, status, corsHeaders(request, env, extraHeaders));
}

export function normalizeSightWord(value) {
  const word = String(value == null ? "" : value).trim().toLowerCase();
  if (!word || word.length < 1 || word.length > 40) return null;
  if (!WORD_RE.test(word)) return null;
  return word;
}

function asPriority(value, fallback = 0) {
  if (value == null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function asActive(value, fallback = 1) {
  if (value == null || value === "") return fallback;
  if (value === true || value === 1 || value === "1") return 1;
  if (value === false || value === 0 || value === "0") return 0;
  return fallback;
}

function deckVersion(rows) {
  if (!rows || !rows.length) return "empty";
  let max = "";
  for (const row of rows) {
    const stamp = row && row.updated_at ? String(row.updated_at) : "";
    if (stamp > max) max = stamp;
  }
  return max || "empty";
}

function parseDays(value) {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    const day = String(item || "").trim();
    if (DATE_RE.test(day) && out.indexOf(day) < 0) out.push(day);
  }
  out.sort();
  return out;
}

function progressFromRow(row) {
  return {
    hanzi: row.hanzi,
    correct_days: parseDays(row.correct_days),
    got_it_count: Number(row.got_it_count) || 0,
    shaky_count: Number(row.shaky_count) || 0,
    missed_count: Number(row.missed_count) || 0,
    read_taps: Number(row.read_taps) || 0,
    listen_replays: Number(row.listen_replays) || 0,
    last_rating: row.last_rating || null,
    last_seen_at: row.last_seen_at || null,
    updated_at: row.updated_at
  };
}

function emptyProgress(hanzi) {
  return {
    hanzi,
    correct_days: [],
    got_it_count: 0,
    shaky_count: 0,
    missed_count: 0,
    read_taps: 0,
    listen_replays: 0,
    last_rating: null,
    last_seen_at: null,
    updated_at: null
  };
}

function nonNegInt(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) return null;
  return n;
}

function mergeCounter(existing, incomingAbs, incomingDelta) {
  let next = existing;
  const abs = nonNegInt(incomingAbs);
  if (abs != null) next = Math.max(next, abs);
  const delta = nonNegInt(incomingDelta);
  if (delta != null) next = next + delta;
  return next;
}

function newerStamp(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return String(b) > String(a) ? b : a;
}

async function listCapyRows(env) {
  const { results } = await env.DB.prepare(
    "SELECT word, active, priority, source, updated_at FROM capy_sight_words"
  ).all();
  return results || [];
}

async function upsertCapyWord(env, word, fields) {
  const existing = await env.DB.prepare(
    "SELECT word, active, priority, source, updated_at FROM capy_sight_words WHERE word = ?"
  ).bind(word).first();
  const stamp = nowIso();
  const active = fields.active != null ? asActive(fields.active, existing ? existing.active : 1) : existing ? existing.active : 1;
  const priority = fields.priority != null ? asPriority(fields.priority, existing ? existing.priority : 0) : existing ? existing.priority : 0;
  const source = fields.source != null && String(fields.source).trim()
    ? String(fields.source).trim()
    : existing && existing.source
      ? existing.source
      : "manual";
  if (existing) {
    await env.DB.prepare(
      "UPDATE capy_sight_words SET active = ?, priority = ?, source = ?, updated_at = ? WHERE word = ?"
    ).bind(active, priority, source, stamp, word).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO capy_sight_words (word, active, priority, source, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(word, active, priority, source, stamp).run();
  }
  return env.DB.prepare(
    "SELECT word, active, priority, source, updated_at FROM capy_sight_words WHERE word = ?"
  ).bind(word).first();
}

export async function getCapySightWords(request, env) {
  const rows = await listCapyRows(env);
  const words = rows
    .filter((row) => Number(row.active) === 1)
    .sort((a, b) => {
      if (Number(b.priority) !== Number(a.priority)) return Number(b.priority) - Number(a.priority);
      if (String(b.updated_at) !== String(a.updated_at)) return String(b.updated_at) < String(a.updated_at) ? -1 : 1;
      return String(a.word).localeCompare(String(b.word));
    })
    .map((row) => ({ word: row.word, priority: Number(row.priority) || 0 }));
  const removed = rows
    .filter((row) => Number(row.active) === 0)
    .map((row) => row.word)
    .sort((a, b) => String(a).localeCompare(String(b)));
  return corsJson(
    request,
    env,
    { version: deckVersion(rows), words, removed },
    200,
    { "Cache-Control": "public, max-age=60" }
  );
}

export async function listAdminSightWords(env) {
  const { results } = await env.DB.prepare(
    "SELECT word, active, priority, source, updated_at FROM capy_sight_words ORDER BY active DESC, priority DESC, word ASC"
  ).all();
  return jsonResponse({ items: results || [] });
}

function collectSightWordOps(body) {
  const ops = [];
  if (Array.isArray(body.items)) {
    for (const item of body.items) {
      if (typeof item === "string") ops.push({ word: item, active: 1 });
      else if (item && typeof item === "object") ops.push(item);
    }
  }
  if (Array.isArray(body.add)) {
    for (const item of body.add) {
      if (typeof item === "string") ops.push({ word: item, active: 1 });
      else if (item && typeof item === "object") ops.push({ ...item, active: item.active != null ? item.active : 1 });
    }
  }
  if (Array.isArray(body.remove)) {
    for (const item of body.remove) {
      const word = typeof item === "string" ? item : item && item.word;
      ops.push({ word, active: 0 });
    }
  }
  return ops;
}

export async function postAdminSightWords(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "JSON body must be an object" }, 400);
  }
  const ops = collectSightWordOps(body);
  if (!ops.length) return jsonResponse({ error: "No sight words to update" }, 400);
  const items = [];
  for (const op of ops) {
    const word = normalizeSightWord(op.word);
    if (!word) return jsonResponse({ error: "Each word must be 1-40 letters, with optional apostrophes, hyphens, or spaces" }, 400);
    items.push(await upsertCapyWord(env, word, op));
  }
  return jsonResponse({ ok: true, count: items.length, items });
}

export async function deleteAdminSightWord(env, rawWord) {
  let decoded = rawWord;
  try {
    decoded = decodeURIComponent(rawWord);
  } catch {
    decoded = rawWord;
  }
  const word = normalizeSightWord(decoded);
  if (!word) return jsonResponse({ error: "Each word must be 1-40 letters, with optional apostrophes, hyphens, or spaces" }, 400);
  await upsertCapyWord(env, word, { active: 0 });
  return jsonResponse({ ok: true, word, active: 0 });
}

async function recordAttempt(env, ipHash) {
  await env.DB.prepare("INSERT INTO admin_login_attempts (ip_hash, attempted_at) VALUES (?, ?)").bind(ipHash, nowIso()).run();
}

function makeWpSession(role, env) {
  const now = Math.floor(Date.now() / 1000);
  return {
    role,
    v: String(env.SESSION_VERSION || "1"),
    iat: now,
    exp: now + SESSION_MAX_AGE
  };
}

export async function postWpAuth(request, env) {
  if (!env.SESSION_SECRET || !env.READER_PASSPHRASE_HASH || !env.ADMIN_PASSPHRASE_HASH) {
    return corsJson(request, env, { error: "Server error" }, 500);
  }
  if (!corsOriginAllowed(request, env)) {
    return corsJson(request, env, { error: "Forbidden" }, 403);
  }

  const ipHash = await hashIp(clientIp(request), env.SESSION_SECRET);
  const cutoff = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString();
  await env.DB.prepare("DELETE FROM admin_login_attempts WHERE attempted_at < ?").bind(cutoff).run();
  const countRow = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ip_hash = ? AND attempted_at >= ?"
  ).bind(ipHash, cutoff).first();
  if ((countRow && Number(countRow.n)) >= LOGIN_MAX_FAILURES) {
    return corsJson(request, env, { error: "Too many attempts. Try again later." }, 429);
  }

  let body;
  try {
    body = await readJson(request);
  } catch {
    return corsJson(request, env, { error: "Invalid JSON" }, 400);
  }
  const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
  if (!passphrase) {
    await recordAttempt(env, ipHash);
    return corsJson(request, env, { error: "Invalid passphrase" }, 401);
  }

  const adminOk = await verifyPassphrase(passphrase, env.ADMIN_PASSPHRASE_HASH);
  const readerOk = adminOk ? false : await verifyPassphrase(passphrase, env.READER_PASSPHRASE_HASH);
  if (!adminOk && !readerOk) {
    await recordAttempt(env, ipHash);
    return corsJson(request, env, { error: "Invalid passphrase" }, 401);
  }

  const role = adminOk ? "admin" : "reader";
  const session = makeWpSession(role, env);
  const token = await signSession(session, env.SESSION_SECRET);
  return corsJson(request, env, {
    ok: true,
    token,
    role,
    expiresAt: new Date(session.exp * 1000).toISOString()
  });
}

export async function getWpDeck(request, env) {
  const { results } = await env.DB.prepare(
    "SELECT hanzi, pinyin, english, breakdown, city, active, priority, source, updated_at FROM wp_words"
  ).all();
  const rows = results || [];
  const words = rows
    .filter((row) => Number(row.active) === 1)
    .sort((a, b) => {
      if (Number(b.priority) !== Number(a.priority)) return Number(b.priority) - Number(a.priority);
      if (String(b.updated_at) !== String(a.updated_at)) return String(b.updated_at) < String(a.updated_at) ? -1 : 1;
      return String(a.hanzi).localeCompare(String(b.hanzi));
    })
    .map((row) => ({
      hanzi: row.hanzi,
      pinyin: row.pinyin,
      english: row.english,
      breakdown: row.breakdown,
      city: row.city,
      priority: Number(row.priority) || 0,
      source: row.source
    }));
  const removed = rows
    .filter((row) => Number(row.active) === 0)
    .map((row) => row.hanzi)
    .sort((a, b) => String(a).localeCompare(String(b)));
  return corsJson(
    request,
    env,
    { version: deckVersion(rows), words, removed },
    200,
    { "Cache-Control": "public, max-age=60" }
  );
}

async function readWpSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const header = request.headers.get("Authorization") || "";
  const bearer = header.match(/^Bearer\s+(.+)$/i);
  let token = bearer ? bearer[1].trim() : "";
  if (!token) {
    const cookies = parseCookies(request.headers.get("Cookie"));
    token = cookies[SESSION_COOKIE] || "";
  }
  if (!token) return null;
  const payload = await verifySession(token, env.SESSION_SECRET);
  if (!payload) return null;
  if (payload.role !== "reader" && payload.role !== "admin") return null;
  if (String(payload.v) !== String(env.SESSION_VERSION || "1")) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) return null;
  return payload;
}

async function loadProgressMap(env) {
  const { results } = await env.DB.prepare(
    "SELECT hanzi, correct_days, got_it_count, shaky_count, missed_count, read_taps, listen_replays, last_rating, last_seen_at, updated_at FROM wp_progress"
  ).all();
  const progress = {};
  for (const row of results || []) progress[row.hanzi] = progressFromRow(row);
  return progress;
}

export async function getWpProgress(request, env) {
  const session = await readWpSession(request, env);
  if (!session) return corsJson(request, env, { error: "Unauthorized" }, 401);
  return corsJson(request, env, { progress: await loadProgressMap(env) });
}

function collectProgressItems(body) {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.items)) return body.items;
  if (body && typeof body === "object" && body.hanzi) return [body];
  return [];
}

const WP_PROGRESS_BATCH = 50;

function mergeProgressValues(existing, item) {
  const hanzi = existing.hanzi;
  const incomingDays = parseDays(item.correct_days);
  const days = existing.correct_days.slice();
  for (const day of incomingDays) {
    if (days.indexOf(day) < 0) days.push(day);
  }
  days.sort();
  const next = {
    hanzi,
    correct_days: days,
    last_rating: existing.last_rating,
    last_seen_at: existing.last_seen_at
  };
  for (const key of COUNTERS) {
    next[key] = mergeCounter(existing[key] || 0, item[key], item[DELTAS[key]]);
  }
  if (item.last_rating != null && RATINGS.has(String(item.last_rating))) {
    next.last_rating = String(item.last_rating);
  }
  if (item.last_seen_at) {
    next.last_seen_at = newerStamp(existing.last_seen_at, String(item.last_seen_at));
  }
  return next;
}

function progressWriteStatement(env, next, existed, stamp) {
  if (existed) {
    return env.DB.prepare(
      `UPDATE wp_progress SET correct_days = ?, got_it_count = ?, shaky_count = ?, missed_count = ?, read_taps = ?, listen_replays = ?, last_rating = ?, last_seen_at = ?, updated_at = ? WHERE hanzi = ?`
    ).bind(
      JSON.stringify(next.correct_days),
      next.got_it_count,
      next.shaky_count,
      next.missed_count,
      next.read_taps,
      next.listen_replays,
      next.last_rating,
      next.last_seen_at,
      stamp,
      next.hanzi
    );
  }
  return env.DB.prepare(
    `INSERT INTO wp_progress (hanzi, correct_days, got_it_count, shaky_count, missed_count, read_taps, listen_replays, last_rating, last_seen_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    next.hanzi,
    JSON.stringify(next.correct_days),
    next.got_it_count,
    next.shaky_count,
    next.missed_count,
    next.read_taps,
    next.listen_replays,
    next.last_rating,
    next.last_seen_at,
    stamp
  );
}

async function runProgressBatches(env, statements) {
  if (!statements.length) return;
  for (let i = 0; i < statements.length; i += WP_PROGRESS_BATCH) {
    await env.DB.batch(statements.slice(i, i + WP_PROGRESS_BATCH));
  }
}

export async function postWpProgress(request, env) {
  if (!corsOriginAllowed(request, env)) {
    return corsJson(request, env, { error: "Forbidden" }, 403);
  }
  const session = await readWpSession(request, env);
  if (!session) return corsJson(request, env, { error: "Unauthorized" }, 401);
  let body;
  try {
    body = await readJson(request);
  } catch {
    return corsJson(request, env, { error: "Invalid JSON" }, 400);
  }
  const items = collectProgressItems(body);
  if (!items.length) return corsJson(request, env, { error: "No progress items" }, 400);
  for (const item of items) {
    if (!item || typeof item !== "object") {
      return corsJson(request, env, { error: "Each item must be an object" }, 400);
    }
    const hanzi = String(item.hanzi != null ? item.hanzi : "").trim();
    if (!hanzi) return corsJson(request, env, { error: "hanzi is required" }, 400);
  }

  const existingMap = await loadProgressMap(env);
  const existed = new Set(Object.keys(existingMap));
  const mergedState = {};
  for (const hanzi of existed) {
    const row = existingMap[hanzi];
    mergedState[hanzi] = {
      ...row,
      correct_days: (row.correct_days || []).slice()
    };
  }
  const touched = [];
  const touchedSet = new Set();
  for (const item of items) {
    const hanzi = String(item.hanzi).trim();
    const existing = mergedState[hanzi] || emptyProgress(hanzi);
    mergedState[hanzi] = mergeProgressValues(existing, item);
    if (!touchedSet.has(hanzi)) {
      touchedSet.add(hanzi);
      touched.push(hanzi);
    }
  }

  const stamp = nowIso();
  const statements = touched.map((hanzi) =>
    progressWriteStatement(env, mergedState[hanzi], existed.has(hanzi), stamp)
  );
  await runProgressBatches(env, statements);
  return corsJson(request, env, { ok: true, merged: items.length, progress: await loadProgressMap(env) });
}

export async function handleCorsApi(request, env, path) {
  if (request.method === "OPTIONS") return corsPreflight(request, env);
  if (path === "/api/capy/sight-words" && request.method === "GET") {
    return getCapySightWords(request, env);
  }
  if (path === "/api/wp/auth" && request.method === "POST") {
    return postWpAuth(request, env);
  }
  if (path === "/api/wp/deck" && request.method === "GET") {
    return getWpDeck(request, env);
  }
  if (path === "/api/wp/progress" && request.method === "GET") {
    return getWpProgress(request, env);
  }
  if (path === "/api/wp/progress" && request.method === "POST") {
    return postWpProgress(request, env);
  }
  return corsJson(request, env, { error: "Method not allowed" }, 405);
}

function weaknessScore(row) {
  const days = parseDays(row.correct_days);
  return (
    (Number(row.missed_count) || 0) * 3 +
    (Number(row.shaky_count) || 0) * 2 +
    (Number(row.read_taps) || 0) * 2 +
    (Number(row.listen_replays) || 0) -
    days.length * 2
  );
}

function enrichProgress(row, word) {
  const progress = progressFromRow(row);
  return {
    ...progress,
    pinyin: word ? word.pinyin : null,
    english: word ? word.english : null,
    breakdown: word ? word.breakdown : null,
    city: word ? word.city : null,
    active: word ? Number(word.active) : null,
    weakness: weaknessScore(row)
  };
}

export async function getAdminWpSummary(env) {
  const { results: progressRows } = await env.DB.prepare(
    "SELECT hanzi, correct_days, got_it_count, shaky_count, missed_count, read_taps, listen_replays, last_rating, last_seen_at, updated_at FROM wp_progress"
  ).all();
  const { results: wordRows } = await env.DB.prepare(
    "SELECT hanzi, pinyin, english, breakdown, city, active, priority, source, updated_at FROM wp_words"
  ).all();
  const wordsByHanzi = new Map((wordRows || []).map((row) => [row.hanzi, row]));
  const rows = progressRows || [];
  const mastered = [];
  const weakWords = [];
  const strengths = [];
  const sinceDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const since = sinceDate.toISOString();
  let recentCount = 0;

  for (const row of rows) {
    const item = enrichProgress(row, wordsByHanzi.get(row.hanzi));
    const days = item.correct_days.length;
    const isMastered = days >= 3;
    if (isMastered) mastered.push(item);
    const weak =
      !isMastered ||
      item.missed_count > 0 ||
      item.shaky_count > 0 ||
      item.read_taps > 0;
    if (weak) weakWords.push(item);
    const strong =
      days >= 2 ||
      (item.got_it_count >= 3 && item.missed_count === 0 && item.last_rating !== "missed");
    if (strong) strengths.push(item);
    if (item.last_seen_at && String(item.last_seen_at) >= since) recentCount += 1;
  }

  weakWords.sort((a, b) => {
    if (b.weakness !== a.weakness) return b.weakness - a.weakness;
    return String(b.last_seen_at || "").localeCompare(String(a.last_seen_at || ""));
  });
  strengths.sort((a, b) => b.correct_days.length - a.correct_days.length || b.got_it_count - a.got_it_count);

  return jsonResponse({
    totalTracked: rows.length,
    mastered,
    weakWords,
    strengths,
    recentActivity: {
      since,
      count: recentCount
    }
  });
}

function normalizeHanzi(value) {
  const hanzi = String(value == null ? "" : value).trim();
  if (!hanzi || hanzi.length > 16) return null;
  return hanzi;
}

async function upsertWpWord(env, item) {
  const hanzi = normalizeHanzi(item.hanzi);
  if (!hanzi) return { error: "hanzi is required" };
  const existing = await env.DB.prepare("SELECT * FROM wp_words WHERE hanzi = ?").bind(hanzi).first();
  const pinyin = item.pinyin != null ? String(item.pinyin) : existing ? existing.pinyin : "";
  const english = item.english != null ? String(item.english) : existing ? existing.english : "";
  if (!existing && (!pinyin || !english)) return { error: "pinyin and english are required" };
  const breakdown = item.breakdown !== undefined ? (item.breakdown == null ? null : String(item.breakdown)) : existing ? existing.breakdown : null;
  const city = item.city != null && String(item.city).trim() ? String(item.city).trim() : existing && existing.city ? existing.city : "custom";
  const active = item.active != null ? asActive(item.active, existing ? existing.active : 1) : existing ? existing.active : 1;
  const priority = item.priority != null ? asPriority(item.priority, existing ? existing.priority : 0) : existing ? existing.priority : 0;
  const source = item.source != null && String(item.source).trim()
    ? String(item.source).trim()
    : existing && existing.source
      ? existing.source
      : "manual";
  const stamp = nowIso();
  if (existing) {
    await env.DB.prepare(
      "UPDATE wp_words SET pinyin = ?, english = ?, breakdown = ?, city = ?, active = ?, priority = ?, source = ?, updated_at = ? WHERE hanzi = ?"
    ).bind(pinyin, english, breakdown, city, active, priority, source, stamp, hanzi).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO wp_words (hanzi, pinyin, english, breakdown, city, active, priority, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(hanzi, pinyin, english, breakdown, city, active, priority, source, stamp).run();
  }
  return { ok: true };
}

export async function postAdminWpWords(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "JSON body must be an object" }, 400);
  }
  const items = Array.isArray(body.items) ? body.items : [body];
  if (!items.length) return jsonResponse({ error: "No words to update" }, 400);
  let count = 0;
  for (const item of items) {
    if (!item || typeof item !== "object") return jsonResponse({ error: "Each item must be an object" }, 400);
    const result = await upsertWpWord(env, item);
    if (result.error) return jsonResponse({ error: result.error }, 400);
    count += 1;
  }
  return jsonResponse({ ok: true, count });
}

export async function deleteAdminWpWord(env, rawHanzi) {
  let decoded = rawHanzi;
  try {
    decoded = decodeURIComponent(rawHanzi);
  } catch {
    decoded = rawHanzi;
  }
  const hanzi = normalizeHanzi(decoded);
  if (!hanzi) return jsonResponse({ error: "hanzi is required" }, 400);
  const existing = await env.DB.prepare("SELECT hanzi FROM wp_words WHERE hanzi = ?").bind(hanzi).first();
  const stamp = nowIso();
  if (existing) {
    await env.DB.prepare("UPDATE wp_words SET active = 0, updated_at = ? WHERE hanzi = ?").bind(stamp, hanzi).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO wp_words (hanzi, pinyin, english, breakdown, city, active, priority, source, updated_at) VALUES (?, '', '', NULL, 'custom', 0, 0, 'manual', ?)"
    ).bind(hanzi, stamp).run();
  }
  return jsonResponse({ ok: true, hanzi, active: 0 });
}
