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
  readJson,
  readJsonLimited
} from "./http.js";

export const PUBLIC_SITE_ORIGIN = "https://sneezypenguin.com";
export const CORS_PATHS = new Set([
  "/api/capy/sight-words",
  "/api/capy/auth",
  "/api/capy/progress",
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

async function readProgressJson(request, env) {
  try {
    return { body: await readJsonLimited(request) };
  } catch (err) {
    if (err && err.status === 413) {
      return { error: corsJson(request, env, { error: "Payload too large" }, 413) };
    }
    return { error: corsJson(request, env, { error: "Invalid JSON" }, 400) };
  }
}

function sameList(a, b) {
  const left = Array.isArray(a) ? a : [];
  const right = Array.isArray(b) ? b : [];
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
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

function progressFromRow(row, demote) {
  const removed = demote && Array.isArray(demote.removed_days) ? demote.removed_days : [];
  const days = parseDays(row.correct_days).filter((day) => removed.indexOf(day) < 0);
  return {
    hanzi: row.hanzi,
    correct_days: days,
    removed_days: removed.slice(),
    demoted_on: demote && Array.isArray(demote.demoted_on) ? demote.demoted_on.slice() : [],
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
    updated_at: null,
    removed_days: [],
    demoted_on: []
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

async function loadWpDemotionMap(env) {
  let results = [];
  try {
    const queried = await env.DB.prepare(
      "SELECT hanzi, demoted_on, removed_day, previous_level, new_level, game, created_at FROM wp_demotions"
    ).all();
    results = queried.results || [];
  } catch {
    results = [];
  }
  const map = {};
  for (const row of results) {
    if (!map[row.hanzi]) map[row.hanzi] = { demoted_on: [], removed_days: [] };
    if (row.demoted_on && map[row.hanzi].demoted_on.indexOf(row.demoted_on) < 0) {
      map[row.hanzi].demoted_on.push(row.demoted_on);
    }
    if (row.removed_day && map[row.hanzi].removed_days.indexOf(row.removed_day) < 0) {
      map[row.hanzi].removed_days.push(row.removed_day);
    }
  }
  for (const hanzi of Object.keys(map)) {
    map[hanzi].demoted_on.sort();
    map[hanzi].removed_days.sort();
  }
  return map;
}

async function loadProgressMap(env) {
  const { results } = await env.DB.prepare(
    "SELECT hanzi, correct_days, got_it_count, shaky_count, missed_count, read_taps, listen_replays, last_rating, last_seen_at, updated_at FROM wp_progress"
  ).all();
  const demotes = await loadWpDemotionMap(env);
  const progress = {};
  for (const row of results || []) progress[row.hanzi] = progressFromRow(row, demotes[row.hanzi]);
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
  const removed = parseDays((existing.removed_days || []).concat(item.removed_days || []));
  if (item.removed_day && DATE_RE.test(String(item.removed_day))) {
    if (removed.indexOf(String(item.removed_day)) < 0) removed.push(String(item.removed_day));
    removed.sort();
  }
  const demotedOn = parseDays((existing.demoted_on || []).concat(item.demoted_on || []));
  if (item.demoted_on_day && DATE_RE.test(String(item.demoted_on_day))) {
    if (demotedOn.indexOf(String(item.demoted_on_day)) < 0) demotedOn.push(String(item.demoted_on_day));
    demotedOn.sort();
  }
  /* Union correct days, then drop any day recorded as removed by a demotion.
     A stale device that still has the removed day cannot put it back. A later
     correct rating adds a new date; it does not restore the removed day. */
  const days = existing.correct_days.slice();
  for (const day of incomingDays) {
    if (days.indexOf(day) < 0) days.push(day);
  }
  const kept = days.filter((day) => removed.indexOf(day) < 0);
  kept.sort();
  const next = {
    hanzi,
    correct_days: kept,
    removed_days: removed,
    demoted_on: demotedOn,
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

function wpProgressUnchanged(existing, next) {
  if (!existing || !next) return false;
  return sameList(existing.correct_days, next.correct_days)
    && (Number(existing.got_it_count) || 0) === (Number(next.got_it_count) || 0)
    && (Number(existing.shaky_count) || 0) === (Number(next.shaky_count) || 0)
    && (Number(existing.missed_count) || 0) === (Number(next.missed_count) || 0)
    && (Number(existing.read_taps) || 0) === (Number(next.read_taps) || 0)
    && (Number(existing.listen_replays) || 0) === (Number(next.listen_replays) || 0)
    && (existing.last_rating || null) === (next.last_rating || null)
    && (existing.last_seen_at || null) === (next.last_seen_at || null);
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
  const parsed = await readProgressJson(request, env);
  if (parsed.error) return parsed.error;
  const body = parsed.body;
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
  const statements = [];
  for (const hanzi of touched) {
    const next = mergedState[hanzi];
    const prev = existingMap[hanzi];
    if (existed.has(hanzi) && wpProgressUnchanged(prev, next)) continue;
    statements.push(progressWriteStatement(env, next, existed.has(hanzi), stamp));
  }
  const storedDemotions = await loadWpDemotionMap(env);
  for (const hanzi of touched) {
    const next = mergedState[hanzi];
    const demoteDays = next.demoted_on || [];
    const removedDays = next.removed_days || [];
    const already = storedDemotions[hanzi] && Array.isArray(storedDemotions[hanzi].demoted_on)
      ? storedDemotions[hanzi].demoted_on
      : [];
    for (let i = 0; i < demoteDays.length; i++) {
      const day = demoteDays[i];
      if (already.indexOf(day) >= 0) continue;
      const removed = removedDays[i] || removedDays[removedDays.length - 1] || null;
      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO wp_demotions (hanzi, demoted_on, removed_day, previous_level, new_level, game, created_at)
           VALUES (?, ?, ?, 3, 2, 'wandering-panda', ?)`
        ).bind(hanzi, day, removed, stamp)
      );
    }
  }
  await runProgressBatches(env, statements);
  return corsJson(request, env, { ok: true, merged: items.length, progress: await loadProgressMap(env) });
}

const CAPY_PROGRESS_BATCH = 50;
const CAPY_ITEM_LIMIT = 200;
const CAPY_COUNTER_MAX = 1000000;
const CAPY_WORD_MAX = 40;
const CAPY_DAY_LIMIT = 400;

function capyWord(value) {
  return normalizeSightWord(value);
}

function capyBox(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 3) return null;
  return n;
}

function capyCounter(value) {
  if (value == null || value === "") return 0;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > CAPY_COUNTER_MAX) return null;
  return n;
}

function capyDays(value) {
  if (value == null) return [];
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(raw) || raw.length > CAPY_DAY_LIMIT) return null;
  const out = [];
  for (const item of raw) {
    const day = String(item || "").trim();
    if (!DATE_RE.test(day)) return null;
    if (out.indexOf(day) < 0) out.push(day);
  }
  out.sort();
  return out;
}

function emptyCapyProgress(word) {
  return {
    word,
    box: 0,
    correct_days: [],
    reset_days: [],
    demoted_on: [],
    removed_days: [],
    got_it_count: 0,
    try_again_count: 0,
    hint_count: 0,
    last_seen_at: null,
    updated_at: null
  };
}

function capyProgressFromRow(row) {
  return {
    word: row.word,
    box: Math.max(0, Math.min(3, Number(row.box) || 0)),
    correct_days: parseDays(row.correct_days),
    reset_days: parseDays(row.reset_days),
    demoted_on: parseDays(row.demoted_on),
    removed_days: parseDays(row.removed_days),
    got_it_count: Number(row.got_it_count) || 0,
    try_again_count: Number(row.try_again_count) || 0,
    hint_count: Number(row.hint_count) || 0,
    last_seen_at: row.last_seen_at || null,
    updated_at: row.updated_at
  };
}

/* Replay Capy Leitner events. Later events win: a demotion dated on or after
   the last correct day keeps the word at box 2 even if a stale device still
   reports box 3. A correct day after the demotion can raise the box again.
   MAX(box) is not used, because that would resurrect mastery from a stale copy. */
function replayCapyBox(rec, storedBox) {
  const days = parseDays(rec.correct_days);
  const resets = parseDays(rec.reset_days);
  const demotes = parseDays(rec.demoted_on);
  const events = parseDays(days.concat(resets).concat(demotes));
  const startBox = Math.max(0, Math.min(3, Number(storedBox) || 0));
  let box = days.length ? 0 : startBox;
  let lastCold = "";
  for (const day of events) {
    if (resets.indexOf(day) >= 0) {
      box = 0;
      lastCold = "";
    }
    if (demotes.indexOf(day) >= 0 && box >= 3) {
      box = 2;
      lastCold = day;
    }
    if (days.indexOf(day) >= 0 && lastCold !== day) {
      if (!(demotes.indexOf(day) >= 0 && box === 2)) {
        box = Math.min(3, box + 1);
        lastCold = day;
      }
    }
  }
  if (!days.length && demotes.length && startBox >= 3) box = 2;
  const lastCorrect = days.length ? days[days.length - 1] : "";
  const lastDemote = demotes.length ? demotes[demotes.length - 1] : "";
  if (lastDemote && (!lastCorrect || lastDemote >= lastCorrect) && box >= 3) box = 2;
  return box;
}

function mergeCapyWord(existing, item) {
  const next = emptyCapyProgress(existing.word);
  next.correct_days = parseDays((existing.correct_days || []).concat(item.correct_days || []));
  next.reset_days = parseDays((existing.reset_days || []).concat(item.reset_days || []));
  next.demoted_on = parseDays((existing.demoted_on || []).concat(item.demoted_on || []));
  next.removed_days = parseDays((existing.removed_days || []).concat(item.removed_days || []));
  next.got_it_count = Math.max(existing.got_it_count || 0, capyCounter(item.got_it_count) || 0);
  next.try_again_count = Math.max(existing.try_again_count || 0, capyCounter(item.try_again_count) || 0);
  next.hint_count = Math.max(existing.hint_count || 0, capyCounter(item.hint_count) || 0);
  next.last_seen_at = newerStamp(existing.last_seen_at, item.last_seen_at ? String(item.last_seen_at) : null);
  const storedBox = Math.max(existing.box || 0, capyBox(item.box) == null ? 0 : capyBox(item.box));
  next.box = replayCapyBox(next, storedBox);
  return next;
}

async function loadCapyProgressMap(env) {
  const { results } = await env.DB.prepare(
    "SELECT word, box, correct_days, reset_days, demoted_on, removed_days, got_it_count, try_again_count, hint_count, last_seen_at, updated_at FROM capy_progress"
  ).all();
  const progress = {};
  for (const row of results || []) progress[row.word] = capyProgressFromRow(row);
  return progress;
}

async function loadCapyState(env) {
  const row = await env.DB.prepare(
    "SELECT id, unlocked_count, stars, updated_at FROM capy_state WHERE id = 1"
  ).first();
  if (!row) return { unlocked_count: 5, stars: 0, updated_at: null };
  return {
    unlocked_count: Number(row.unlocked_count) || 0,
    stars: Number(row.stars) || 0,
    updated_at: row.updated_at || null
  };
}

async function loadCapyDemotionDays(env) {
  const map = {};
  try {
    const { results } = await env.DB.prepare(
      "SELECT word, demoted_on FROM capy_demotions"
    ).all();
    for (const row of results || []) {
      if (!map[row.word]) map[row.word] = [];
      if (row.demoted_on && map[row.word].indexOf(row.demoted_on) < 0) {
        map[row.word].push(row.demoted_on);
      }
    }
  } catch {
    return {};
  }
  return map;
}

function capyProgressUnchanged(existing, next) {
  if (!existing || !next) return false;
  return (Number(existing.box) || 0) === (Number(next.box) || 0)
    && sameList(existing.correct_days, next.correct_days)
    && sameList(existing.reset_days, next.reset_days)
    && sameList(existing.demoted_on, next.demoted_on)
    && sameList(existing.removed_days, next.removed_days)
    && (Number(existing.got_it_count) || 0) === (Number(next.got_it_count) || 0)
    && (Number(existing.try_again_count) || 0) === (Number(next.try_again_count) || 0)
    && (Number(existing.hint_count) || 0) === (Number(next.hint_count) || 0)
    && (existing.last_seen_at || null) === (next.last_seen_at || null);
}

function recordCapyDemotions(env, word, days, previousLevel, newLevel, stamp, already) {
  const statements = [];
  const stored = Array.isArray(already) ? already : [];
  for (const day of days) {
    if (stored.indexOf(day) >= 0) continue;
    statements.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO capy_demotions (word, demoted_on, previous_level, new_level, game, created_at)
         VALUES (?, ?, ?, ?, 'capy', ?)`
      ).bind(word, day, previousLevel, newLevel, stamp)
    );
  }
  return statements;
}

export async function postCapyAuth(request, env) {
  return postWpAuth(request, env);
}

export async function getCapyProgress(request, env) {
  const session = await readWpSession(request, env);
  if (!session) return corsJson(request, env, { error: "Unauthorized" }, 401);
  return corsJson(request, env, {
    progress: await loadCapyProgressMap(env),
    state: await loadCapyState(env)
  });
}

function collectCapyItems(body) {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.items)) return body.items;
  if (body && typeof body === "object" && body.word) return [body];
  return [];
}

function validateCapyItem(item) {
  if (!item || typeof item !== "object") return "Each item must be an object";
  const word = capyWord(item.word);
  if (!word) return "Each word must be 1-40 letters, with optional apostrophes, hyphens, or spaces";
  if (item.box != null && capyBox(item.box) == null) return "box must be an integer from 0 to 3";
  if (item.got_it_count != null && capyCounter(item.got_it_count) == null) return "got_it_count is out of range";
  if (item.try_again_count != null && capyCounter(item.try_again_count) == null) return "try_again_count is out of range";
  if (item.hint_count != null && capyCounter(item.hint_count) == null) return "hint_count is out of range";
  if (item.correct_days != null && capyDays(item.correct_days) == null) return "correct_days must be YYYY-MM-DD dates";
  if (item.reset_days != null && capyDays(item.reset_days) == null) return "reset_days must be YYYY-MM-DD dates";
  if (item.demoted_on != null && capyDays(item.demoted_on) == null) return "demoted_on must be YYYY-MM-DD dates";
  if (item.removed_days != null && capyDays(item.removed_days) == null) return "removed_days must be YYYY-MM-DD dates";
  if (item.last_seen_at != null && typeof item.last_seen_at !== "string") return "last_seen_at must be a string";
  if (item.last_seen_at && String(item.last_seen_at).length > 40) return "last_seen_at is too long";
  return null;
}

export async function postCapyProgress(request, env) {
  if (!corsOriginAllowed(request, env)) {
    return corsJson(request, env, { error: "Forbidden" }, 403);
  }
  const session = await readWpSession(request, env);
  if (!session) return corsJson(request, env, { error: "Unauthorized" }, 401);
  const parsed = await readProgressJson(request, env);
  if (parsed.error) return parsed.error;
  const body = parsed.body;
  if (!body || typeof body !== "object") {
    return corsJson(request, env, { error: "JSON body must be an object" }, 400);
  }
  const items = collectCapyItems(body);
  const stateIn = body.state && typeof body.state === "object" ? body.state : null;
  if (!items.length && !stateIn) return corsJson(request, env, { error: "No progress items" }, 400);
  if (items.length > CAPY_ITEM_LIMIT) return corsJson(request, env, { error: "Too many progress items" }, 400);
  for (const item of items) {
    const error = validateCapyItem(item);
    if (error) return corsJson(request, env, { error }, 400);
  }
  if (stateIn) {
    if (stateIn.unlocked_count != null && capyCounter(stateIn.unlocked_count) == null) {
      return corsJson(request, env, { error: "unlocked_count is out of range" }, 400);
    }
    if (stateIn.stars != null && capyCounter(stateIn.stars) == null) {
      return corsJson(request, env, { error: "stars is out of range" }, 400);
    }
  }

  const existingMap = await loadCapyProgressMap(env);
  const existed = new Set(Object.keys(existingMap));
  const mergedState = {};
  for (const word of existed) mergedState[word] = { ...existingMap[word] };
  const touched = [];
  const touchedSet = new Set();
  const demotionWrites = [];
  const stamp = nowIso();
  const storedDemotions = await loadCapyDemotionDays(env);
  for (const item of items) {
    const word = capyWord(item.word);
    const existing = mergedState[word] || emptyCapyProgress(word);
    const incomingDays = capyDays(item.demoted_on) || [];
    mergedState[word] = mergeCapyWord(existing, {
      ...item,
      word,
      correct_days: capyDays(item.correct_days) || [],
      reset_days: capyDays(item.reset_days) || [],
      demoted_on: incomingDays,
      removed_days: capyDays(item.removed_days) || []
    });
    if (incomingDays.length) {
      const writes = recordCapyDemotions(env, word, incomingDays, 3, 2, stamp, storedDemotions[word]);
      for (const stmt of writes) demotionWrites.push(stmt);
    }
    if (!touchedSet.has(word)) {
      touchedSet.add(word);
      touched.push(word);
    }
  }

  const statements = [];
  for (const word of touched) {
    const next = mergedState[word];
    if (existed.has(word) && capyProgressUnchanged(existingMap[word], next)) continue;
    if (existed.has(word)) {
      statements.push(
        env.DB.prepare(
          `UPDATE capy_progress SET box = ?, correct_days = ?, reset_days = ?, demoted_on = ?, removed_days = ?, got_it_count = ?, try_again_count = ?, hint_count = ?, last_seen_at = ?, updated_at = ? WHERE word = ?`
        ).bind(
          next.box,
          JSON.stringify(next.correct_days),
          JSON.stringify(next.reset_days),
          JSON.stringify(next.demoted_on),
          JSON.stringify(next.removed_days),
          next.got_it_count,
          next.try_again_count,
          next.hint_count,
          next.last_seen_at,
          stamp,
          word
        )
      );
    } else {
      statements.push(
        env.DB.prepare(
          `INSERT INTO capy_progress (word, box, correct_days, reset_days, demoted_on, removed_days, got_it_count, try_again_count, hint_count, last_seen_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          word,
          next.box,
          JSON.stringify(next.correct_days),
          JSON.stringify(next.reset_days),
          JSON.stringify(next.demoted_on),
          JSON.stringify(next.removed_days),
          next.got_it_count,
          next.try_again_count,
          next.hint_count,
          next.last_seen_at,
          stamp
        )
      );
    }
  }

  const currentState = await loadCapyState(env);
  let nextState = currentState;
  if (stateIn) {
    nextState = {
      unlocked_count: Math.max(currentState.unlocked_count, capyCounter(stateIn.unlocked_count) || 0),
      stars: Math.max(currentState.stars, capyCounter(stateIn.stars) || 0),
      updated_at: stamp
    };
    const stateUnchanged = currentState.updated_at
      && nextState.unlocked_count === currentState.unlocked_count
      && nextState.stars === currentState.stars;
    if (!stateUnchanged) {
      if (currentState.updated_at) {
        statements.push(
          env.DB.prepare(
            "UPDATE capy_state SET unlocked_count = ?, stars = ?, updated_at = ? WHERE id = 1"
          ).bind(nextState.unlocked_count, nextState.stars, stamp)
        );
      } else {
        statements.push(
          env.DB.prepare(
            "INSERT INTO capy_state (id, unlocked_count, stars, updated_at) VALUES (1, ?, ?, ?)"
          ).bind(nextState.unlocked_count, nextState.stars, stamp)
        );
      }
    }
  }

  const allStatements = statements.concat(demotionWrites);
  for (let i = 0; i < allStatements.length; i += CAPY_PROGRESS_BATCH) {
    await env.DB.batch(allStatements.slice(i, i + CAPY_PROGRESS_BATCH));
  }
  return corsJson(request, env, {
    ok: true,
    merged: items.length,
    progress: await loadCapyProgressMap(env),
    state: await loadCapyState(env)
  });
}

function capyWeakScore(row) {
  return (Number(row.try_again_count) || 0) * 3 + (Number(row.hint_count) || 0) * 2 - (Number(row.box) || 0) * 2;
}

export async function getAdminCapySummary(env) {
  const { results } = await env.DB.prepare(
    "SELECT word, box, correct_days, reset_days, demoted_on, removed_days, got_it_count, try_again_count, hint_count, last_seen_at, updated_at FROM capy_progress"
  ).all();
  const { results: demoteRows } = await env.DB.prepare(
    "SELECT word, demoted_on, previous_level, new_level, game, created_at FROM capy_demotions ORDER BY demoted_on DESC, word ASC"
  ).all();
  const rows = results || [];
  const mastered = [];
  const learningByBox = {
    0: { count: 0, words: [] },
    1: { count: 0, words: [] },
    2: { count: 0, words: [] }
  };
  const weakWords = [];
  const strengths = [];
  const sinceDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const since = sinceDate.toISOString();
  let recentCount = 0;
  for (const row of rows) {
    const item = capyProgressFromRow(row);
    item.weakness = capyWeakScore(row);
    if (item.box >= 3) mastered.push(item);
    else if (learningByBox[item.box]) {
      learningByBox[item.box].words.push(item.word);
      learningByBox[item.box].count += 1;
    }
    if (item.box < 3 || item.try_again_count > 0 || item.hint_count > 0) weakWords.push(item);
    if (item.box >= 2 || (item.got_it_count >= 3 && item.try_again_count === 0)) strengths.push(item);
    if (item.last_seen_at && String(item.last_seen_at) >= since) recentCount += 1;
  }
  weakWords.sort((a, b) => b.weakness - a.weakness || String(a.word).localeCompare(String(b.word)));
  strengths.sort((a, b) => b.box - a.box || b.got_it_count - a.got_it_count);
  const slipped = (demoteRows || []).map((row) => ({
    word: row.word,
    date: row.demoted_on,
    previous_level: Number(row.previous_level) || 3,
    new_level: Number(row.new_level) || 2,
    game: row.game || "capy"
  }));
  return jsonResponse({
    totalTracked: rows.length,
    mastered,
    learningByBox,
    weakWords,
    strengths,
    recentActivity: { since, count: recentCount },
    state: await loadCapyState(env),
    slipped,
    recentlyDemoted: slipped
  });
}

export async function handleCorsApi(request, env, path) {
  if (request.method === "OPTIONS") return corsPreflight(request, env);
  if (path === "/api/capy/sight-words" && request.method === "GET") {
    return getCapySightWords(request, env);
  }
  if (path === "/api/capy/auth" && request.method === "POST") {
    return postCapyAuth(request, env);
  }
  if (path === "/api/capy/progress" && request.method === "GET") {
    return getCapyProgress(request, env);
  }
  if (path === "/api/capy/progress" && request.method === "POST") {
    return postCapyProgress(request, env);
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
  const demotes = await loadWpDemotionMap(env);
  const mastered = [];
  const weakWords = [];
  const strengths = [];
  const sinceDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const since = sinceDate.toISOString();
  let recentCount = 0;

  for (const row of rows) {
    const item = enrichProgress(row, wordsByHanzi.get(row.hanzi));
    const demote = demotes[row.hanzi];
    if (demote) {
      item.removed_days = demote.removed_days.slice();
      item.demoted_on = demote.demoted_on.slice();
      item.correct_days = item.correct_days.filter((day) => demote.removed_days.indexOf(day) < 0);
    }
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

  let demoteRows = [];
  try {
    const queried = await env.DB.prepare(
      "SELECT hanzi, demoted_on, removed_day, previous_level, new_level, game, created_at FROM wp_demotions ORDER BY demoted_on DESC, hanzi ASC"
    ).all();
    demoteRows = queried.results || [];
  } catch {
    demoteRows = [];
  }
  const slipped = demoteRows.map((row) => ({
    word: row.hanzi,
    hanzi: row.hanzi,
    date: row.demoted_on,
    previous_level: Number(row.previous_level) || 3,
    new_level: Number(row.new_level) || 2,
    removed_day: row.removed_day || null,
    game: row.game || "wandering-panda"
  }));

  return jsonResponse({
    totalTracked: rows.length,
    mastered,
    weakWords,
    strengths,
    recentActivity: {
      since,
      count: recentCount
    },
    slipped,
    recentlyDemoted: slipped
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
