import {
  hashIp,
  signSession,
  verifyPassphrase,
  verifySession
} from "./crypto.js";
import { evaluateGate, localDateInZone } from "./gate.js";
import {
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  clearSessionCookie,
  clientIp,
  htmlResponse,
  isMutating,
  jsonResponse,
  newId,
  nowIso,
  originAllowed,
  parseCookies,
  readJson,
  securityHeaders,
  sessionCookie
} from "./http.js";
import {
  etagMatches,
  MAX_IMAGE_BYTES,
  mediaBound,
  pageImageKey,
  publicPagePayload,
  validateExternalHttpsUrl,
  validateImageUpload
} from "./media.js";
import {
  applySightTargets,
  mergeSightTargets,
  normalizeSightTargets,
  tokenizePage
} from "./tokenize.js";
import { WEBHOOK_EVENT, deliverWebhook, webhookConfigured } from "./webhook.js";
import {
  deleteAdminSightWord,
  deleteAdminWpWord,
  getAdminCapySummary,
  getAdminWpSummary,
  handleCorsApi,
  isCorsApiPath,
  listAdminSightWords,
  postAdminSightWords,
  postAdminWpWords,
  withCors
} from "./dynamic.js";

const STATIC_EXT = /\.(css|js|svg|png|ico|woff2?|map|txt)$/i;
const ASSET_CONTENT_TYPES = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  html: "text/html; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  map: "application/json; charset=utf-8"
};
const BATCH_CHUNK = 40;
const GATED_READER_JS = new Set(["/reader.js", "/book-view.js"]);
const GATED_ADMIN_JS = new Set(["/admin.js"]);
const GAP_TYPES = ["reminder", "decoding", "guessed", "sight_word", "vocab", "unknown"];
const GAP_TYPE_ERROR = "gap_type must be reminder, decoding, guessed, sight_word, vocab, or unknown";

function isGapType(value) {
  return GAP_TYPES.includes(value);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (err) {
      console.error(JSON.stringify({ msg: "unhandled", error: String(err && err.message ? err.message : err) }));
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, "") || "/";
      if (path.startsWith("/api/")) {
        const response = jsonResponse({ error: "Server error" }, 500);
        return isCorsApiPath(path) ? withCors(request, env, response) : response;
      }
      return htmlResponse("<!DOCTYPE html><title>Error</title><p>Something went wrong.</p>", 500);
    }
  }
};

export async function handleRequest(request, env, ctx = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path.startsWith("/api/")) {
    return handleApi(request, env, path, ctx);
  }
  return handlePage(request, env, path);
}

async function handleApi(request, env, path, ctx) {
  if (isCorsApiPath(path)) {
    return handleCorsApi(request, env, path);
  }

  if (isMutating(request.method) && !originAllowed(request, env)) {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  if (path === "/api/health" && request.method === "GET") {
    return jsonResponse({ ok: true });
  }
  if (path === "/api/auth/login" && request.method === "POST") {
    return login(request, env);
  }
  if (path === "/api/auth/logout" && request.method === "POST") {
    return logout();
  }
  if (path === "/api/auth/session" && request.method === "GET") {
    const session = await readSession(request, env);
    if (!session) return jsonResponse({ authenticated: false });
    return withRefresh(jsonResponse({ authenticated: true, role: session.role }), session, env);
  }

  const session = await readSession(request, env);
  if (!session) return jsonResponse({ error: "Unauthorized" }, 401);

  if (path.startsWith("/api/admin/")) {
    if (session.role !== "admin") return withRefresh(jsonResponse({ error: "Forbidden" }, 403), session, env);
    const response = await handleAdminApi(request, env, path, session, ctx);
    return withRefresh(response, session, env);
  }

  const response = await handleAuthedApi(request, env, path, session);
  return withRefresh(response, session, env);
}

async function handlePage(request, env, path) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  if (GATED_READER_JS.has(path) || GATED_ADMIN_JS.has(path)) {
    return serveGatedScript(request, env, path);
  }

  if (STATIC_EXT.test(path) || path.startsWith("/css/") || path.startsWith("/js/")) {
    return serveAsset(request, env, path);
  }

  const session = await readSession(request, env);

  if (path === "/login" || path === "/login.html") {
    if (session) {
      return redirect(session.role === "admin" ? "/admin" : "/reader", session, env);
    }
    return serveHtml(request, env, "/login.html", session);
  }

  if (!session) {
    if (path === "/" || path === "/reader" || path === "/admin" || path === "/reader.html" || path === "/admin.html" || path === "/index.html") {
      return serveHtml(request, env, "/login.html", null);
    }
    if (path === "/404" || path === "/404.html") {
      return serveHtml(request, env, "/404.html", null, 404);
    }
    return serveHtml(request, env, "/404.html", null, 404);
  }

  if (path === "/") {
    return redirect(session.role === "admin" ? "/admin" : "/reader", session, env);
  }
  if (path === "/reader" || path === "/reader.html") {
    if (session.role === "admin") return redirect("/admin", session, env);
    return serveHtml(request, env, "/reader.html", session);
  }
  if (path === "/admin" || path === "/admin.html") {
    if (session.role !== "admin") return redirect("/reader", session, env);
    return serveHtml(request, env, "/admin.html", session);
  }
  if (path === "/404.html") {
    return serveHtml(request, env, "/404.html", session, 404);
  }

  return serveHtml(request, env, "/404.html", session, 404);
}

async function serveGatedScript(request, env, path) {
  const session = await readSession(request, env);
  if (!session) return jsonResponse({ error: "Unauthorized" }, 401);
  if (GATED_ADMIN_JS.has(path) && session.role !== "admin") {
    return withRefresh(jsonResponse({ error: "Forbidden" }, 403), session, env);
  }
  const response = await serveAsset(request, env, path);
  return withRefresh(response, session, env);
}

async function handleAuthedApi(request, env, path, session) {
  if (path === "/api/tracks" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, slug, public_label, mode, difficulty_level FROM tracks ORDER BY slug"
    ).all();
    return jsonResponse({ tracks: results || [] });
  }

  let match = path.match(/^\/api\/tracks\/([^/]+)\/books$/);
  if (match && request.method === "GET") {
    const track = await env.DB.prepare("SELECT id, slug FROM tracks WHERE slug = ?").bind(match[1]).first();
    if (!track) return jsonResponse({ error: "Not found" }, 404);
    const sql =
      session.role === "admin"
        ? "SELECT id, track_id, number, title, status, source, published_at, created_at FROM books WHERE track_id = ? ORDER BY number"
        : "SELECT id, track_id, number, title, status, published_at FROM books WHERE track_id = ? AND status = 'published' ORDER BY number";
    const { results } = await env.DB.prepare(sql).bind(track.id).all();
    return jsonResponse({ books: results || [] });
  }

  match = path.match(/^\/api\/books\/([^/]+)\/pages\/([^/]+)\/image$/);
  if (match && request.method === "GET") {
    return getPageImage(request, env, decodeURIComponent(match[1]), match[2], session);
  }

  match = path.match(/^\/api\/books\/([^/]+)\/flags$/);
  if (match && request.method === "POST") {
    return toggleBookFlag(request, env, decodeURIComponent(match[1]), session);
  }

  match = path.match(/^\/api\/books\/([^/]+)\/boom$/);
  if (match && request.method === "POST") {
    return boomSightWord(request, env, decodeURIComponent(match[1]), session);
  }

  match = path.match(/^\/api\/books\/([^/]+)$/);
  if (match && request.method === "GET") {
    return getBook(env, match[1], session);
  }

  return jsonResponse({ error: "Not found" }, 404);
}

async function handleAdminApi(request, env, path, session, ctx) {
  let match = path.match(/^\/api\/admin\/tracks\/([^/]+)$/);
  if (match && request.method === "GET") {
    return getAdminTrack(env, match[1]);
  }
  if (match && request.method === "PATCH") {
    return patchAdminTrack(request, env, match[1]);
  }

  match = path.match(/^\/api\/admin\/tracks\/([^/]+)\/words$/);
  if (match && request.method === "GET") {
    return listWords(env, match[1]);
  }
  if (match && request.method === "POST") {
    return createWord(request, env, match[1]);
  }
  if (match && request.method === "PATCH") {
    return patchWord(request, env, match[1]);
  }

  match = path.match(/^\/api\/admin\/tracks\/([^/]+)\/gate$/);
  if (match && request.method === "GET") {
    return getGate(env, match[1]);
  }

  if (path === "/api/admin/books" && request.method === "POST") {
    return createBook(request, env);
  }

  match = path.match(/^\/api\/admin\/books\/([^/]+)\/pages\/([^/]+)\/image$/);
  if (match && request.method === "PUT") {
    return putPageImage(request, env, decodeURIComponent(match[1]), match[2]);
  }
  if (match && request.method === "DELETE") {
    return deletePageImage(env, decodeURIComponent(match[1]), match[2]);
  }

  match = path.match(/^\/api\/admin\/books\/([^/]+)$/);
  if (match && request.method === "PATCH") {
    return patchBook(request, env, match[1]);
  }

  if (path === "/api/admin/sessions" && request.method === "POST") {
    return createSession(request, env, session);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/submit$/);
  if (match && request.method === "POST") {
    return submitSession(request, env, match[1], session, ctx);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/flags$/);
  if (match && request.method === "PUT") {
    return putFlag(request, env, match[1], session);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/flags\/([^/]+)$/);
  if (match && request.method === "PATCH") {
    return patchFlag(request, env, match[1], match[2]);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/mood-taps$/);
  if (match && request.method === "GET") {
    return listMoodTaps(env, match[1]);
  }
  if (match && request.method === "POST") {
    return createMoodTap(request, env, match[1]);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/voice-memos$/);
  if (match && request.method === "GET") {
    return listVoiceMemos(env, match[1]);
  }
  if (match && request.method === "POST") {
    return createVoiceMemo(request, env, match[1]);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)$/);
  if (match && request.method === "GET") {
    return getAdminSession(env, match[1]);
  }

  if (path === "/api/admin/sight-words" && request.method === "GET") {
    return listAdminSightWords(env);
  }
  if (path === "/api/admin/sight-words" && request.method === "POST") {
    return postAdminSightWords(request, env);
  }
  match = path.match(/^\/api\/admin\/sight-words\/([^/]+)$/);
  if (match && request.method === "DELETE") {
    return deleteAdminSightWord(env, match[1]);
  }

  if (path === "/api/admin/wp/summary" && request.method === "GET") {
    return getAdminWpSummary(env);
  }
  if (path === "/api/admin/capy/summary" && request.method === "GET") {
    return getAdminCapySummary(env);
  }
  if (path === "/api/admin/wp/words" && request.method === "POST") {
    return postAdminWpWords(request, env);
  }
  match = path.match(/^\/api\/admin\/wp\/words\/([^/]+)$/);
  if (match && request.method === "DELETE") {
    return deleteAdminWpWord(env, match[1]);
  }

  if (path === "/api/admin/audit" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, action, entity, entity_id, detail, created_at FROM admin_audit ORDER BY created_at DESC LIMIT 200"
    ).all();
    return jsonResponse({ audit: results || [] });
  }

  return jsonResponse({ error: "Not found" }, 404);
}

async function login(request, env) {
  if (!env.SESSION_SECRET || !env.READER_PASSPHRASE_HASH || !env.ADMIN_PASSPHRASE_HASH) {
    return jsonResponse({ error: "Server error" }, 500);
  }

  const ipHash = await hashIp(clientIp(request), env.SESSION_SECRET);
  const cutoff = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString();
  await env.DB.prepare("DELETE FROM admin_login_attempts WHERE attempted_at < ?").bind(cutoff).run();
  const countRow = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ip_hash = ? AND attempted_at >= ?"
  ).bind(ipHash, cutoff).first();
  if ((countRow && Number(countRow.n)) >= LOGIN_MAX_FAILURES) {
    return jsonResponse({ error: "Too many attempts. Try again later." }, 429);
  }

  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  const role = body.role === "admin" ? "admin" : body.role === "reader" ? "reader" : null;
  const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
  if (!role || !passphrase) {
    await recordAttempt(env, ipHash);
    return jsonResponse({ error: "Sign-in failed" }, 401);
  }

  const stored = role === "admin" ? env.ADMIN_PASSPHRASE_HASH : env.READER_PASSPHRASE_HASH;
  const ok = await verifyPassphrase(passphrase, stored);
  if (!ok) {
    await recordAttempt(env, ipHash);
    return jsonResponse({ error: "Sign-in failed" }, 401);
  }

  const session = makeSessionPayload(role, env);
  const token = await signSession(session, env.SESSION_SECRET);
  return jsonResponse(
    { ok: true, role },
    200,
    { "Set-Cookie": sessionCookie(token) }
  );
}

function logout() {
  return jsonResponse({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
}

async function recordAttempt(env, ipHash) {
  await env.DB.prepare("INSERT INTO admin_login_attempts (ip_hash, attempted_at) VALUES (?, ?)").bind(ipHash, nowIso()).run();
}

function makeSessionPayload(role, env) {
  const now = Math.floor(Date.now() / 1000);
  return {
    role,
    v: String(env.SESSION_VERSION || "1"),
    iat: now,
    exp: now + SESSION_MAX_AGE
  };
}

async function readSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const cookies = parseCookies(request.headers.get("Cookie"));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const payload = await verifySession(token, env.SESSION_SECRET);
  if (!payload) return null;
  if (payload.role !== "reader" && payload.role !== "admin") return null;
  if (String(payload.v) !== String(env.SESSION_VERSION || "1")) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) return null;
  return payload;
}

async function withRefresh(response, session, env) {
  if (!session || !env.SESSION_SECRET) return response;
  const next = makeSessionPayload(session.role, env);
  const token = await signSession(next, env.SESSION_SECRET);
  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", sessionCookie(token));
  return new Response(response.body, { status: response.status, headers });
}

function redirect(location, session, env) {
  const headers = securityHeaders({ Location: location });
  const response = new Response(null, { status: 302, headers });
  return session ? withRefresh(response, session, env) : response;
}

async function serveHtml(request, env, assetPath, session, status = 200) {
  const asset = await fetchAsset(request, env, assetPath);
  const body = await asset.text();
  const response = htmlResponse(body, asset.ok ? status : asset.status);
  return session ? withRefresh(response, session, env) : response;
}

function contentTypeForPath(path) {
  const match = String(path || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  if (!match) return null;
  return ASSET_CONTENT_TYPES[match[1]] || null;
}

function hasContentType(headers) {
  const value = headers.get("Content-Type");
  return Boolean(value && String(value).trim());
}

async function serveAsset(request, env, path) {
  const asset = await fetchAsset(request, env, path);
  const headers = new Headers(asset.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  // Fill in a MIME type only for successful asset bodies. Error responses keep
  // their original status and are not relabeled as CSS or JavaScript.
  if (asset.ok && !hasContentType(headers)) {
    const type = contentTypeForPath(path);
    if (type) headers.set("Content-Type", type);
  }
  return new Response(asset.body, { status: asset.status, headers });
}

async function fetchAsset(request, env, path) {
  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
    return new Response("Missing asset binding", { status: 500 });
  }
  const url = new URL(path, request.url);
  return env.ASSETS.fetch(new Request(url, { method: "GET" }));
}

async function readerTrackScope(env) {
  const { results } = await env.DB.prepare("SELECT id FROM tracks").all();
  return new Set((results || []).map((row) => row.id));
}

async function loadVisibleBook(env, bookId, session) {
  const book = await env.DB.prepare("SELECT * FROM books WHERE id = ?").bind(bookId).first();
  if (!book) return { error: jsonResponse({ error: "Not found" }, 404) };
  if (session.role !== "admin") {
    if (book.status !== "published") {
      return { error: jsonResponse({ error: "Not found" }, 404) };
    }
    const scope = await readerTrackScope(env);
    if (!scope.has(book.track_id)) {
      return { error: jsonResponse({ error: "Forbidden" }, 403) };
    }
  }
  return { book };
}

async function getBook(env, bookId, session) {
  const visible = await loadVisibleBook(env, bookId, session);
  if (visible.error) return visible.error;
  const book = visible.book;
  const { results: pages } = await env.DB.prepare(
    "SELECT book_id, page_num, image_url, image_key, image_content_type, image_updated_at, text FROM book_pages WHERE book_id = ? ORDER BY page_num"
  ).bind(bookId).all();
  const { results: tokens } = await env.DB.prepare(
    "SELECT book_id, page_num, word_index, token, kind, sentence_index, sentence_text, is_sight_target FROM page_tokens WHERE book_id = ? ORDER BY page_num, word_index"
  ).bind(bookId).all();
  const track = await env.DB.prepare(
    "SELECT id, slug, public_label, mode FROM tracks WHERE id = ?"
  ).bind(book.track_id).first();
  const { results: stars } = await env.DB.prepare(
    "SELECT page_num, word_index, popped_at FROM sight_word_stars WHERE book_id = ? ORDER BY page_num, word_index"
  ).bind(bookId).all();

  const payload = {
    book: {
      id: book.id,
      track_id: book.track_id,
      number: book.number,
      title: book.title,
      status: book.status,
      published_at: book.published_at,
      pdf_drive_url: book.pdf_drive_url || null
    },
    track: track
      ? { id: track.id, slug: track.slug, public_label: track.public_label, mode: track.mode }
      : null,
    pages: (pages || []).map((page) => publicPagePayload(bookId, page, { admin: session.role === "admin" })),
    tokens: (tokens || []).map((token) => ({
      ...token,
      is_sight_target: Number(token.is_sight_target) === 1 ? 1 : 0
    })),
    stars: stars || []
  };

  const openSession = await loadOpenSession(env, bookId);
  payload.session = openSession || null;
  payload.flags = openSession ? await listSessionFlags(env, openSession.id) : [];

  if (session.role === "admin") {
    payload.book.level_snapshot = book.level_snapshot;
    payload.book.pdf_drive_file_id = book.pdf_drive_file_id;
    payload.book.source = book.source;
    payload.book.created_at = book.created_at;
    const { results: sessions } = await env.DB.prepare(
      "SELECT id, book_id, track_id, status, rubric_json, notes, started_at, completed_at, submitted_by, idempotency_key, webhook_status, webhook_fired_at FROM read_sessions WHERE book_id = ? ORDER BY started_at"
    ).bind(bookId).all();
    payload.sessions = sessions || [];
  }

  return jsonResponse(payload);
}

async function loadOpenSession(env, bookId) {
  return env.DB.prepare(
    `SELECT id, book_id, track_id, status, rubric_json, notes, started_at, completed_at, submitted_by, idempotency_key, webhook_status, webhook_fired_at
     FROM read_sessions
     WHERE book_id = ? AND status = 'open' AND completed_at IS NULL
     ORDER BY started_at DESC LIMIT 1`
  ).bind(bookId).first();
}

async function listSessionFlags(env, sessionId) {
  const { results } = await env.DB.prepare(
    "SELECT id, session_id, book_id, page_num, word_index, word, sentence_context, gap_type, state, flagged_by, created_at, updated_at FROM word_flags WHERE session_id = ? ORDER BY page_num, word_index"
  ).bind(sessionId).all();
  return results || [];
}

async function ensureOpenSession(env, book, role) {
  const open = await loadOpenSession(env, book.id);
  if (open) return open;
  const id = newId("session");
  await env.DB.prepare(
    `INSERT INTO read_sessions (id, book_id, track_id, status, rubric_json, notes, started_at, completed_at, submitted_by)
     VALUES (?, ?, ?, 'open', NULL, NULL, ?, NULL, NULL)`
  ).bind(id, book.id, book.track_id, nowIso()).run();
  await audit(env, "create_session", "session", id, { book_id: book.id, by: role });
  return loadOpenSession(env, book.id);
}

async function toggleBookFlag(request, env, bookId, session) {
  if (session.role !== "reader" && session.role !== "admin") {
    return jsonResponse({ error: "Forbidden" }, 403);
  }
  const visible = await loadVisibleBook(env, bookId, session);
  if (visible.error) return visible.error;
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const pageNum = Number(body.page_num);
  const wordIndex = Number(body.word_index);
  const openSession = await ensureOpenSession(env, visible.book, session.role);
  if (!openSession) return jsonResponse({ error: "Could not open a reading session" }, 500);

  let undo = body.undo;
  if (undo == null) {
    const existing = await env.DB.prepare(
      "SELECT state FROM word_flags WHERE session_id = ? AND book_id = ? AND page_num = ? AND word_index = ?"
    ).bind(openSession.id, visible.book.id, pageNum, wordIndex).first();
    undo = Boolean(existing && existing.state === "needs_work");
  }

  const written = await writeWordFlag(env, openSession, session, {
    page_num: pageNum,
    word_index: wordIndex,
    undo: Boolean(undo),
    gap_type: body.gap_type
  });
  if (written.error) return written.error;
  return jsonResponse({
    session: openSession,
    flag: written.flag,
    flags: await listSessionFlags(env, openSession.id)
  });
}

function isJsonObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function listBookStars(env, bookId) {
  const { results } = await env.DB.prepare(
    "SELECT page_num, word_index, popped_at FROM sight_word_stars WHERE book_id = ? ORDER BY page_num, word_index"
  ).bind(bookId).all();
  return results || [];
}

async function boomProgress(env, bookId, pageNum) {
  const stars = await listBookStars(env, bookId);
  const totalRow = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM page_tokens WHERE book_id = ? AND kind = 'word' AND is_sight_target = 1"
  ).bind(bookId).first();
  const pageTotalRow = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM page_tokens WHERE book_id = ? AND page_num = ? AND kind = 'word' AND is_sight_target = 1"
  ).bind(bookId, pageNum).first();
  const pageEarnedRow = await env.DB.prepare(
    `SELECT COUNT(*) AS n
     FROM sight_word_stars s
     JOIN page_tokens t
       ON t.book_id = s.book_id AND t.page_num = s.page_num AND t.word_index = s.word_index
     WHERE s.book_id = ? AND s.page_num = ? AND t.kind = 'word' AND t.is_sight_target = 1`
  ).bind(bookId, pageNum).first();
  const totalTargets = totalRow ? Number(totalRow.n) : 0;
  const earnedCount = stars.length;
  const pageTotal = pageTotalRow ? Number(pageTotalRow.n) : 0;
  const pageEarned = pageEarnedRow ? Number(pageEarnedRow.n) : 0;
  return {
    stars,
    earned_count: earnedCount,
    total_targets: totalTargets,
    page_complete: pageTotal > 0 && pageEarned >= pageTotal,
    book_complete: totalTargets > 0 && earnedCount >= totalTargets
  };
}

async function boomSightWord(request, env, bookId, session) {
  if (session.role !== "reader" && session.role !== "admin") {
    return jsonResponse({ error: "Forbidden" }, 403);
  }
  const visible = await loadVisibleBook(env, bookId, session);
  if (visible.error) return visible.error;

  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!isJsonObject(body)) {
    return jsonResponse({ error: "JSON body must be an object" }, 400);
  }
  if (!Number.isInteger(body.page_num) || !Number.isInteger(body.word_index)) {
    return jsonResponse({ error: "page_num and word_index must be integers" }, 400);
  }

  const token = await env.DB.prepare(
    "SELECT book_id, page_num, word_index, token, kind, is_sight_target FROM page_tokens WHERE book_id = ? AND page_num = ? AND word_index = ?"
  ).bind(visible.book.id, body.page_num, body.word_index).first();
  if (!token) return jsonResponse({ error: "Not found" }, 404);
  if (token.kind !== "word" || Number(token.is_sight_target) !== 1) {
    return jsonResponse({ error: "That word is not a sight target" }, 400);
  }

  const poppedAt = nowIso();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO sight_word_stars (book_id, page_num, word_index, popped_at) VALUES (?, ?, ?, ?)"
  ).bind(visible.book.id, body.page_num, body.word_index, poppedAt).run();
  const star = await env.DB.prepare(
    "SELECT page_num, word_index, popped_at FROM sight_word_stars WHERE book_id = ? AND page_num = ? AND word_index = ?"
  ).bind(visible.book.id, body.page_num, body.word_index).first();
  const progress = await boomProgress(env, visible.book.id, body.page_num);
  await audit(env, "boom_sight_word", "book", visible.book.id, {
    page_num: body.page_num,
    word_index: body.word_index,
    by: session.role
  });
  return jsonResponse({
    ok: true,
    star,
    stars: progress.stars,
    earned_count: progress.earned_count,
    total_targets: progress.total_targets,
    page_complete: progress.page_complete,
    book_complete: progress.book_complete
  });
}

async function getAdminTrack(env, trackId) {
  const track = await env.DB.prepare("SELECT * FROM tracks WHERE id = ?").bind(trackId).first();
  if (!track) return jsonResponse({ error: "Not found" }, 404);
  const meta = await env.DB.prepare("SELECT track_id, private_label, notes FROM track_admin_meta WHERE track_id = ?").bind(trackId).first();
  return jsonResponse({
    track: {
      ...track,
      active_patterns: parseJson(track.active_patterns, []),
      generation_paused: Number(track.generation_paused) === 1
    },
    admin_meta: meta || { track_id: trackId, private_label: null, notes: null }
  });
}

async function patchAdminTrack(request, env, trackId) {
  const track = await env.DB.prepare("SELECT * FROM tracks WHERE id = ?").bind(trackId).first();
  if (!track) return jsonResponse({ error: "Not found" }, 404);
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  const difficulty = body.difficulty_level != null ? Number(body.difficulty_level) : track.difficulty_level;
  const paused = body.generation_paused != null ? (body.generation_paused ? 1 : 0) : track.generation_paused;
  let patterns = track.active_patterns;
  if (body.active_patterns != null) {
    if (!Array.isArray(body.active_patterns)) return jsonResponse({ error: "active_patterns must be an array" }, 400);
    patterns = JSON.stringify(body.active_patterns);
  }
  const updated = nowIso();
  await env.DB.prepare(
    "UPDATE tracks SET difficulty_level = ?, active_patterns = ?, generation_paused = ?, updated_at = ? WHERE id = ?"
  ).bind(difficulty, patterns, paused, updated, trackId).run();

  if (body.private_label !== undefined || body.notes !== undefined) {
    const existing = await env.DB.prepare("SELECT track_id, private_label, notes FROM track_admin_meta WHERE track_id = ?").bind(trackId).first();
    const privateLabel = body.private_label !== undefined ? body.private_label : existing ? existing.private_label : null;
    const notes = body.notes !== undefined ? body.notes : existing ? existing.notes : null;
    if (existing) {
      await env.DB.prepare("UPDATE track_admin_meta SET private_label = ?, notes = ? WHERE track_id = ?").bind(privateLabel, notes, trackId).run();
    } else {
      await env.DB.prepare("INSERT INTO track_admin_meta (track_id, private_label, notes) VALUES (?, ?, ?)").bind(trackId, privateLabel, notes).run();
    }
  }

  await audit(env, "patch_track", "track", trackId, { difficulty_level: difficulty, generation_paused: paused });
  return getAdminTrack(env, trackId);
}

async function listWords(env, trackId) {
  const track = await env.DB.prepare("SELECT id FROM tracks WHERE id = ?").bind(trackId).first();
  if (!track) return jsonResponse({ error: "Not found" }, 404);
  const { results } = await env.DB.prepare(
    "SELECT id, track_id, word, pattern, status, exposures, miss_count, updated_at FROM word_bank WHERE track_id = ? ORDER BY word"
  ).bind(trackId).all();
  return jsonResponse({ words: results || [] });
}

async function createWord(request, env, trackId) {
  const track = await env.DB.prepare("SELECT id FROM tracks WHERE id = ?").bind(trackId).first();
  if (!track) return jsonResponse({ error: "Not found" }, 404);
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const word = String(body.word || "").trim();
  if (!word) return jsonResponse({ error: "word is required" }, 400);
  const status = body.status && ["new", "practicing", "mastered"].includes(body.status) ? body.status : "new";
  const id = newId("word");
  try {
    await env.DB.prepare(
      "INSERT INTO word_bank (id, track_id, word, pattern, status, exposures, miss_count, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, trackId, word, body.pattern || null, status, Number(body.exposures || 0), Number(body.miss_count || 0), nowIso()).run();
  } catch {
    return jsonResponse({ error: "Word already exists on this track" }, 409);
  }
  await audit(env, "create_word", "word", id, { track_id: trackId, word });
  const row = await env.DB.prepare("SELECT * FROM word_bank WHERE id = ?").bind(id).first();
  return jsonResponse({ word: row }, 201);
}

async function patchWord(request, env, trackId) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!body.id) return jsonResponse({ error: "id is required" }, 400);
  const row = await env.DB.prepare("SELECT * FROM word_bank WHERE id = ? AND track_id = ?").bind(body.id, trackId).first();
  if (!row) return jsonResponse({ error: "Not found" }, 404);
  const status = body.status && ["new", "practicing", "mastered"].includes(body.status) ? body.status : row.status;
  const pattern = body.pattern !== undefined ? body.pattern : row.pattern;
  const exposures = body.exposures != null ? Number(body.exposures) : row.exposures;
  const miss = body.miss_count != null ? Number(body.miss_count) : row.miss_count;
  await env.DB.prepare(
    "UPDATE word_bank SET status = ?, pattern = ?, exposures = ?, miss_count = ?, updated_at = ? WHERE id = ?"
  ).bind(status, pattern, exposures, miss, nowIso(), row.id).run();
  await audit(env, "patch_word", "word", row.id, { status });
  const updated = await env.DB.prepare("SELECT * FROM word_bank WHERE id = ?").bind(row.id).first();
  return jsonResponse({ word: updated });
}

function readBookSightTargets(body, pages) {
  const bookTargets = normalizeSightTargets(body && body.sight_targets);
  if (!bookTargets.ok) return bookTargets;
  for (const page of pages || []) {
    if (!page || page.sight_targets === undefined) continue;
    const pageTargets = normalizeSightTargets(page.sight_targets);
    if (!pageTargets.ok) return pageTargets;
  }
  return { ok: true, targets: bookTargets.targets };
}

async function createBook(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const trackId = body.track_id;
  const track = await env.DB.prepare("SELECT * FROM tracks WHERE id = ?").bind(trackId).first();
  if (!track) return jsonResponse({ error: "Track not found" }, 404);
  const number = Number(body.number);
  const title = String(body.title || "").trim();
  if (!Number.isInteger(number) || number < 1 || !title) {
    return jsonResponse({ error: "number and title are required" }, 400);
  }
  const status = ["draft", "published", "archived"].includes(body.status) ? body.status : "draft";
  const source = body.source === "auto" ? "auto" : "manual";
  const pdfCheck = validateExternalHttpsUrl(body.pdf_drive_url);
  if (!pdfCheck.ok) return jsonResponse({ error: pdfCheck.error }, 400);
  const pages = Array.isArray(body.pages) ? body.pages : [];
  const pageUrlError = validatePageImageUrls(pages);
  if (pageUrlError) return pageUrlError;
  const sightCheck = readBookSightTargets(body, pages);
  if (!sightCheck.ok) return jsonResponse({ error: sightCheck.error }, 400);

  const requestedId = body.id != null && String(body.id).trim() ? String(body.id).trim() : null;
  const existingById = requestedId
    ? await env.DB.prepare("SELECT * FROM books WHERE id = ?").bind(requestedId).first()
    : null;
  const existingByNumber = await env.DB.prepare(
    "SELECT * FROM books WHERE track_id = ? AND number = ?"
  ).bind(trackId, number).first();

  if (existingById) {
    if (existingById.track_id !== trackId) {
      return jsonResponse({ error: "Book belongs to a different track" }, 409);
    }
    if (existingByNumber && existingByNumber.id !== existingById.id) {
      return jsonResponse({ error: "Book number already exists on this track" }, 409);
    }
    const publishedAt = status === "published" ? existingById.published_at || nowIso() : existingById.published_at;
    await env.DB.prepare(
      `UPDATE books SET number = ?, title = ?, status = ?, published_at = ?, pdf_drive_url = ?, pdf_drive_file_id = ?, level_snapshot = ? WHERE id = ?`
    ).bind(
      number,
      title,
      status,
      publishedAt,
      pdfCheck.url,
      body.pdf_drive_file_id !== undefined ? body.pdf_drive_file_id : existingById.pdf_drive_file_id,
      body.level_snapshot != null ? Number(body.level_snapshot) : existingById.level_snapshot,
      existingById.id
    ).run();
    await replacePages(env, existingById.id, pages, sightCheck.targets);
    await audit(env, "upsert_book", "book", existingById.id, { track_id: trackId, number, status });
    return getBook(env, existingById.id, { role: "admin" });
  }

  if (existingByNumber) {
    return jsonResponse({ error: "Book number already exists on this track" }, 409);
  }

  const id = requestedId || newId("book");
  const created = nowIso();
  const publishedAt = status === "published" ? created : null;
  try {
    await env.DB.prepare(
      `INSERT INTO books (id, track_id, number, title, level_snapshot, pdf_drive_url, pdf_drive_file_id, status, source, published_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id,
      trackId,
      number,
      title,
      body.level_snapshot != null ? Number(body.level_snapshot) : track.difficulty_level,
      pdfCheck.url,
      body.pdf_drive_file_id || null,
      status,
      source,
      publishedAt,
      created
    ).run();
  } catch {
    return jsonResponse({ error: "Book number already exists on this track" }, 409);
  }
  await replacePages(env, id, pages, sightCheck.targets);
  await audit(env, "create_book", "book", id, { track_id: trackId, number, status });
  return getBook(env, id, { role: "admin" });
}

async function patchBook(request, env, bookId) {
  const book = await env.DB.prepare("SELECT * FROM books WHERE id = ?").bind(bookId).first();
  if (!book) return jsonResponse({ error: "Not found" }, 404);
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const title = body.title != null ? String(body.title).trim() : book.title;
  const status = body.status && ["draft", "published", "archived"].includes(body.status) ? body.status : book.status;
  const publishedAt = status === "published" ? book.published_at || nowIso() : book.published_at;
  let pdfUrl = book.pdf_drive_url;
  if (body.pdf_drive_url !== undefined) {
    const pdfCheck = validateExternalHttpsUrl(body.pdf_drive_url);
    if (!pdfCheck.ok) return jsonResponse({ error: pdfCheck.error }, 400);
    pdfUrl = pdfCheck.url;
  }
  if (Array.isArray(body.pages)) {
    const pageUrlError = validatePageImageUrls(body.pages);
    if (pageUrlError) return pageUrlError;
  }
  const pages = Array.isArray(body.pages) ? body.pages : [];
  const sightCheck = readBookSightTargets(body, pages);
  if (!sightCheck.ok) return jsonResponse({ error: sightCheck.error }, 400);
  await env.DB.prepare(
    `UPDATE books SET title = ?, status = ?, published_at = ?, pdf_drive_url = ?, pdf_drive_file_id = ?, level_snapshot = ? WHERE id = ?`
  ).bind(
    title,
    status,
    publishedAt,
    pdfUrl,
    body.pdf_drive_file_id !== undefined ? body.pdf_drive_file_id : book.pdf_drive_file_id,
    body.level_snapshot != null ? Number(body.level_snapshot) : book.level_snapshot,
    bookId
  ).run();
  if (Array.isArray(body.pages)) {
    await replacePages(env, bookId, body.pages, sightCheck.targets);
  }
  await audit(env, "patch_book", "book", bookId, { status });
  return getBook(env, bookId, { role: "admin" });
}

function validatePageImageUrls(pages) {
  for (const page of pages) {
    if (!page || page.image_url == null || page.image_url === "") continue;
    const check = validateExternalHttpsUrl(page.image_url, { allowGatedPath: true });
    if (!check.ok) return jsonResponse({ error: check.error }, 400);
  }
  return null;
}

async function replacePages(env, bookId, pages, bookSightTargets = []) {
  const { results: existingRows } = await env.DB.prepare(
    "SELECT page_num, image_url, image_key, image_content_type, image_updated_at FROM book_pages WHERE book_id = ?"
  ).bind(bookId).all();
  const existingByPage = new Map((existingRows || []).map((row) => [Number(row.page_num), row]));
  const keptPages = new Set();
  const statements = [
    env.DB.prepare("DELETE FROM sight_word_stars WHERE book_id = ?").bind(bookId),
    env.DB.prepare("DELETE FROM page_tokens WHERE book_id = ?").bind(bookId),
    env.DB.prepare("DELETE FROM book_pages WHERE book_id = ?").bind(bookId)
  ];
  for (const page of pages) {
    const pageNum = Number(page.page_num);
    if (!Number.isInteger(pageNum) || pageNum < 1) continue;
    keptPages.add(pageNum);
    const text = String(page.text || "");
    const previous = existingByPage.get(pageNum) || {};
    let imageUrl = previous.image_url || null;
    if (page.image_url !== undefined) {
      const check = validateExternalHttpsUrl(page.image_url, { allowGatedPath: true });
      imageUrl = check.gated ? previous.image_url || null : check.url;
    }
    statements.push(
      env.DB.prepare(
        `INSERT INTO book_pages (book_id, page_num, image_url, image_key, image_content_type, image_updated_at, text)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        bookId,
        pageNum,
        imageUrl,
        previous.image_key || null,
        previous.image_content_type || null,
        previous.image_updated_at || null,
        text
      )
    );
    const pageTargets = page.sight_targets === undefined
      ? []
      : (normalizeSightTargets(page.sight_targets).targets || []);
    const tokens = applySightTargets(
      tokenizePage(text),
      mergeSightTargets(bookSightTargets, pageTargets)
    );
    for (const token of tokens) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO page_tokens (book_id, page_num, word_index, token, kind, sentence_index, sentence_text, is_sight_target)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          bookId,
          pageNum,
          token.word_index,
          token.token,
          token.kind,
          token.sentence_index,
          token.sentence_text,
          token.is_sight_target
        )
      );
    }
  }
  await runBatch(env, statements);
  if (mediaBound(env)) {
    for (const row of existingRows || []) {
      if (!keptPages.has(Number(row.page_num)) && row.image_key) {
        await env.MEDIA.delete(row.image_key);
      }
    }
  }
}

function parsePageNum(value) {
  const pageNum = Number(value);
  if (!Number.isInteger(pageNum) || pageNum < 1) return null;
  return pageNum;
}

async function loadBookPage(env, bookId, pageNum) {
  const book = await env.DB.prepare("SELECT * FROM books WHERE id = ?").bind(bookId).first();
  if (!book) return { error: jsonResponse({ error: "Not found" }, 404) };
  const page = await env.DB.prepare(
    "SELECT book_id, page_num, image_url, image_key, image_content_type, image_updated_at, text FROM book_pages WHERE book_id = ? AND page_num = ?"
  ).bind(bookId, pageNum).first();
  if (!page) return { error: jsonResponse({ error: "Not found" }, 404) };
  return { book, page };
}

async function putPageImage(request, env, bookId, pageValue) {
  if (!mediaBound(env)) {
    return jsonResponse({ error: "Media storage is not configured" }, 503);
  }
  const pageNum = parsePageNum(pageValue);
  if (!pageNum) return jsonResponse({ error: "Not found" }, 404);
  const loaded = await loadBookPage(env, bookId, pageNum);
  if (loaded.error) return loaded.error;

  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: "Image is too large" }, 413);
  }

  const buffer = await request.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: "Image is too large" }, 413);
  }
  const checked = validateImageUpload(request.headers.get("Content-Type"), bytes);
  if (!checked.ok) return jsonResponse({ error: checked.error }, checked.status);

  const nextKey = pageImageKey(bookId, pageNum, checked.ext);
  const previousKey = loaded.page.image_key;
  await env.MEDIA.put(nextKey, bytes, {
    httpMetadata: { contentType: checked.mime }
  });
  if (previousKey && previousKey !== nextKey) {
    await env.MEDIA.delete(previousKey);
  }

  const updatedAt = nowIso();
  await env.DB.prepare(
    "UPDATE book_pages SET image_key = ?, image_content_type = ?, image_updated_at = ? WHERE book_id = ? AND page_num = ?"
  ).bind(nextKey, checked.mime, updatedAt, bookId, pageNum).run();
  await audit(env, "put_page_image", "book_page", `${bookId}:${pageNum}`, {
    image_key: nextKey,
    content_type: checked.mime,
    bytes: bytes.byteLength
  });
  const page = await env.DB.prepare(
    "SELECT book_id, page_num, image_url, image_key, image_content_type, image_updated_at, text FROM book_pages WHERE book_id = ? AND page_num = ?"
  ).bind(bookId, pageNum).first();
  return jsonResponse({ page: publicPagePayload(bookId, page, { admin: true }) });
}

async function deletePageImage(env, bookId, pageValue) {
  if (!mediaBound(env)) {
    return jsonResponse({ error: "Media storage is not configured" }, 503);
  }
  const pageNum = parsePageNum(pageValue);
  if (!pageNum) return jsonResponse({ error: "Not found" }, 404);
  const loaded = await loadBookPage(env, bookId, pageNum);
  if (loaded.error) return loaded.error;
  if (loaded.page.image_key) {
    await env.MEDIA.delete(loaded.page.image_key);
  }
  await env.DB.prepare(
    "UPDATE book_pages SET image_key = NULL, image_content_type = NULL, image_updated_at = NULL WHERE book_id = ? AND page_num = ?"
  ).bind(bookId, pageNum).run();
  await audit(env, "delete_page_image", "book_page", `${bookId}:${pageNum}`, {
    previous_key: loaded.page.image_key || null
  });
  const page = await env.DB.prepare(
    "SELECT book_id, page_num, image_url, image_key, image_content_type, image_updated_at, text FROM book_pages WHERE book_id = ? AND page_num = ?"
  ).bind(bookId, pageNum).first();
  return jsonResponse({ page: publicPagePayload(bookId, page, { admin: true }) });
}

async function getPageImage(request, env, bookId, pageValue, session) {
  const visible = await loadVisibleBook(env, bookId, session);
  if (visible.error) return visible.error;
  const pageNum = parsePageNum(pageValue);
  if (!pageNum) return jsonResponse({ error: "Not found" }, 404);
  const page = await env.DB.prepare(
    "SELECT book_id, page_num, image_url, image_key, image_content_type, image_updated_at FROM book_pages WHERE book_id = ? AND page_num = ?"
  ).bind(bookId, pageNum).first();
  if (!page || !page.image_key) return jsonResponse({ error: "Not found" }, 404);
  if (!mediaBound(env)) {
    return jsonResponse({ error: "Media storage is not configured" }, 503);
  }

  const object = await env.MEDIA.get(page.image_key);
  if (!object) return jsonResponse({ error: "Not found" }, 404);

  const etag = object.httpEtag || (page.image_updated_at ? `"${page.image_updated_at}"` : null);
  const headers = new Headers({
    "Content-Type": page.image_content_type || "application/octet-stream",
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer"
  });
  if (etag) headers.set("ETag", etag);
  if (etag && etagMatches(request.headers.get("If-None-Match"), etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(object.body, { status: 200, headers });
}

async function runBatch(env, statements) {
  if (!statements.length) return;
  if (typeof env.DB.batch !== "function") {
    for (const statement of statements) await statement.run();
    return;
  }
  for (let i = 0; i < statements.length; i += BATCH_CHUNK) {
    await env.DB.batch(statements.slice(i, i + BATCH_CHUNK));
  }
}

async function createSession(request, env, session) {
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const book = await env.DB.prepare("SELECT * FROM books WHERE id = ?").bind(body.book_id).first();
  if (!book) return jsonResponse({ error: "Book not found" }, 404);
  const submitted = await env.DB.prepare(
    "SELECT id FROM read_sessions WHERE book_id = ? AND status = 'submitted'"
  ).bind(book.id).first();
  if (submitted) return jsonResponse({ error: "This book already has a submitted session" }, 409);
  const open = await env.DB.prepare(
    "SELECT * FROM read_sessions WHERE book_id = ? AND status = 'open' ORDER BY started_at DESC LIMIT 1"
  ).bind(book.id).first();
  if (open) return jsonResponse({ session: open, reused: true });
  const id = newId("session");
  await env.DB.prepare(
    `INSERT INTO read_sessions (id, book_id, track_id, status, rubric_json, notes, started_at, completed_at, submitted_by)
     VALUES (?, ?, ?, 'open', NULL, NULL, ?, NULL, NULL)`
  ).bind(id, book.id, book.track_id, nowIso()).run();
  await audit(env, "create_session", "session", id, { book_id: book.id, by: session.role });
  const row = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(id).first();
  return jsonResponse({ session: row }, 201);
}

function readIdempotencyKey(request, body, sessionId) {
  const header = request.headers.get("Idempotency-Key");
  if (header && String(header).trim()) return String(header).trim();
  if (body && typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) {
    return body.idempotencyKey.trim();
  }
  return `session-submit:${sessionId}`;
}

async function submitSession(request, env, sessionId, auth, ctx) {
  const row = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!row) return jsonResponse({ error: "Not found" }, 404);

  let body = {};
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const idempotencyKey = readIdempotencyKey(request, body, sessionId);

  if (row.status === "submitted") {
    return submittedReplay(env, row, idempotencyKey);
  }

  const existing = await env.DB.prepare(
    "SELECT id FROM read_sessions WHERE book_id = ? AND status = 'submitted'"
  ).bind(row.book_id).first();
  if (existing) return jsonResponse({ error: "This book already has a submitted session" }, 409);

  try {
    await env.DB.prepare(
      `UPDATE read_sessions SET status = 'submitted', rubric_json = ?, notes = ?, completed_at = ?, submitted_by = ?, idempotency_key = ? WHERE id = ? AND status = 'open'`
    ).bind(
      body.rubric_json != null ? JSON.stringify(body.rubric_json) : row.rubric_json,
      body.notes != null ? String(body.notes) : row.notes,
      nowIso(),
      auth.role,
      idempotencyKey,
      sessionId
    ).run();
  } catch {
    const raced = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
    if (raced && raced.status === "submitted") return submittedReplay(env, raced, idempotencyKey);
    return jsonResponse({ error: "This book already has a submitted session" }, 409);
  }

  const updated = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!updated || updated.status !== "submitted") {
    const raced = updated || row;
    if (raced.status === "submitted") return submittedReplay(env, raced, idempotencyKey);
    return jsonResponse({ error: "This book already has a submitted session" }, 409);
  }

  await audit(env, "submit_session", "session", sessionId, { book_id: row.book_id, idempotency_key: idempotencyKey });
  const webhook = await decideAndFireWebhook(env, updated, idempotencyKey, ctx);
  const sessionOut = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  return jsonResponse({ session: sessionOut, webhook });
}

async function submittedReplay(env, row, idempotencyKey) {
  if (row.idempotency_key && row.idempotency_key !== idempotencyKey) {
    return jsonResponse({ error: "Session already submitted" }, 409);
  }
  const webhook = {
    status: row.webhook_status || "skipped_unconfigured",
    idempotencyKey: row.idempotency_key || idempotencyKey,
    replayed: true
  };
  return jsonResponse({ session: row, webhook, idempotent: true });
}

async function decideAndFireWebhook(env, sessionRow, idempotencyKey, ctx) {
  const existingDelivery = await env.DB.prepare(
    "SELECT id, status FROM webhook_deliveries WHERE idempotency_key = ?"
  ).bind(idempotencyKey).first();
  if (existingDelivery) {
    return { status: existingDelivery.status, idempotencyKey, replayed: true };
  }

  const track = await env.DB.prepare("SELECT * FROM tracks WHERE id = ?").bind(sessionRow.track_id).first();
  const localDate = localDateInZone(new Date());
  const existingRun = await env.DB.prepare(
    `SELECT id, decision FROM generation_runs WHERE track_id = ? AND local_date = ? AND decision IN ('started', 'generated')`
  ).bind(sessionRow.track_id, localDate).first();
  const latestPublishedBook = await env.DB.prepare(
    "SELECT id, number, title, published_at FROM books WHERE track_id = ? AND status = 'published' ORDER BY number DESC LIMIT 1"
  ).bind(sessionRow.track_id).first();
  let submittedSession = null;
  if (latestPublishedBook) {
    submittedSession = await env.DB.prepare(
      "SELECT id FROM read_sessions WHERE book_id = ? AND status = 'submitted'"
    ).bind(latestPublishedBook.id).first();
  }
  const gate = evaluateGate({ track, localDate, existingRun, latestPublishedBook, submittedSession });

  if (!gate.allowed && (gate.decision === "skipped_paused" || gate.decision === "skipped_daily_cap")) {
    await recordGeneration(env, {
      trackId: sessionRow.track_id,
      localDate,
      decision: gate.decision,
      gateBookId: sessionRow.book_id,
      detail: { reason: gate.reason, session_id: sessionRow.id, idempotency_key: idempotencyKey }
    });
    await recordWebhook(env, sessionRow.id, idempotencyKey, gate.decision, null, gate.reason);
    await audit(env, "webhook_skipped", "session", sessionRow.id, { status: gate.decision, local_date: localDate });
    return { status: gate.decision, idempotencyKey, localDate };
  }

  if (!webhookConfigured(env)) {
    await recordWebhook(env, sessionRow.id, idempotencyKey, "skipped_unconfigured", null, "Webhook URL or secret is unset");
    await audit(env, "webhook_skipped", "session", sessionRow.id, { status: "skipped_unconfigured" });
    return { status: "skipped_unconfigured", idempotencyKey, localDate };
  }

  if (!gate.allowed) {
    await recordGeneration(env, {
      trackId: sessionRow.track_id,
      localDate,
      decision: gate.decision === "failed" ? "failed" : gate.decision,
      gateBookId: sessionRow.book_id,
      detail: { reason: gate.reason, session_id: sessionRow.id }
    });
    await recordWebhook(env, sessionRow.id, idempotencyKey, gate.decision, null, gate.reason);
    return { status: gate.decision, idempotencyKey, localDate };
  }

  const payload = await buildWebhookPayload(env, sessionRow, track, localDate, idempotencyKey);
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000);
  const runId = await recordGeneration(env, {
    trackId: sessionRow.track_id,
    localDate,
    decision: "started",
    gateBookId: sessionRow.book_id,
    detail: { session_id: sessionRow.id, idempotency_key: idempotencyKey, event: WEBHOOK_EVENT }
  });

  const fire = async () => {
    try {
      const result = await deliverWebhook({
        url: env.BOOK_GEN_WEBHOOK_URL,
        secret: env.BOOK_GEN_WEBHOOK_SECRET,
        timestamp,
        idempotencyKey,
        body
      });
      const status = result.ok ? "delivered" : "failed";
      await recordWebhook(env, sessionRow.id, idempotencyKey, status, result.status, `HTTP ${result.status}`);
      if (!result.ok) {
        await env.DB.prepare(
          "UPDATE generation_runs SET decision = 'failed', detail = ?, finished_at = ? WHERE id = ?"
        ).bind(JSON.stringify({ session_id: sessionRow.id, http_status: result.status }), nowIso(), runId).run();
      } else {
        await env.DB.prepare(
          "UPDATE generation_runs SET finished_at = ? WHERE id = ?"
        ).bind(nowIso(), runId).run();
      }
      await audit(env, "webhook_delivery", "session", sessionRow.id, { status, http_status: result.status });
    } catch (err) {
      await recordWebhook(env, sessionRow.id, idempotencyKey, "failed", null, String(err && err.message ? err.message : err));
      await env.DB.prepare(
        "UPDATE generation_runs SET decision = 'failed', detail = ?, finished_at = ? WHERE id = ?"
      ).bind(JSON.stringify({ session_id: sessionRow.id, error: "delivery_error" }), nowIso(), runId).run();
      await audit(env, "webhook_delivery", "session", sessionRow.id, { status: "failed" });
    }
  };

  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(fire());
    await env.DB.prepare(
      "UPDATE read_sessions SET webhook_status = ?, webhook_fired_at = ? WHERE id = ?"
    ).bind("queued", nowIso(), sessionRow.id).run();
    return { status: "queued", idempotencyKey, localDate };
  }

  await fire();
  const stored = await env.DB.prepare("SELECT webhook_status FROM read_sessions WHERE id = ?").bind(sessionRow.id).first();
  return { status: stored && stored.webhook_status ? stored.webhook_status : "delivered", idempotencyKey, localDate };
}

async function buildWebhookPayload(env, sessionRow, track, localDate, idempotencyKey) {
  const { results: flags } = await env.DB.prepare(
    "SELECT id, page_num, word_index, word, sentence_context, gap_type, state FROM word_flags WHERE session_id = ? AND state = 'needs_work' ORDER BY page_num, word_index"
  ).bind(sessionRow.id).all();
  const { results: moods } = await env.DB.prepare(
    "SELECT id, mood, note, created_at FROM mood_taps WHERE session_id = ? ORDER BY created_at"
  ).bind(sessionRow.id).all();
  const memoCount = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM voice_memos WHERE session_id = ?"
  ).bind(sessionRow.id).first();
  const flaggedWords = flags || [];
  return {
    event: WEBHOOK_EVENT,
    sessionId: sessionRow.id,
    bookId: sessionRow.book_id,
    trackId: sessionRow.track_id,
    trackSlug: track ? track.slug : null,
    localDate,
    idempotencyKey,
    flaggedWordsCount: flaggedWords.length,
    flaggedWords,
    moodTaps: moods || [],
    voiceMemoCount: memoCount ? Number(memoCount.n) : 0
  };
}

async function recordGeneration(env, { trackId, localDate, decision, gateBookId, detail }) {
  const id = newId("run");
  const stamp = nowIso();
  await env.DB.prepare(
    `INSERT INTO generation_runs (id, track_id, local_date, "trigger", decision, gate_book_id, result_book_id, detail, started_at, finished_at)
     VALUES (?, ?, ?, 'admin', ?, ?, NULL, ?, ?, ?)`
  ).bind(id, trackId, localDate, decision, gateBookId || null, JSON.stringify(detail || {}), stamp, stamp).run();
  return id;
}

async function recordWebhook(env, sessionId, idempotencyKey, status, httpStatus, detail) {
  const stamp = nowIso();
  try {
    await env.DB.prepare(
      `INSERT INTO webhook_deliveries (id, session_id, idempotency_key, status, http_status, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(newId("hook"), sessionId, idempotencyKey, status, httpStatus, detail || null, stamp).run();
  } catch {
    // Unique idempotency key: a concurrent retry already recorded this delivery.
  }
  await env.DB.prepare(
    "UPDATE read_sessions SET webhook_status = ?, webhook_fired_at = ? WHERE id = ?"
  ).bind(status, stamp, sessionId).run();
}

async function getAdminSession(env, sessionId) {
  const sessionRow = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!sessionRow) return jsonResponse({ error: "Not found" }, 404);
  const { results: flags } = await env.DB.prepare(
    "SELECT id, session_id, book_id, page_num, word_index, word, sentence_context, gap_type, state, flagged_by, created_at, updated_at FROM word_flags WHERE session_id = ? ORDER BY page_num, word_index"
  ).bind(sessionId).all();
  const { results: moods } = await env.DB.prepare(
    "SELECT id, session_id, mood, note, created_at FROM mood_taps WHERE session_id = ? ORDER BY created_at"
  ).bind(sessionId).all();
  const { results: memos } = await env.DB.prepare(
    "SELECT id, session_id, audio_ref, mime_type, duration_sec, transcript, created_at FROM voice_memos WHERE session_id = ? ORDER BY created_at"
  ).bind(sessionId).all();
  return jsonResponse({
    session: sessionRow,
    flags: flags || [],
    active_flags: (flags || []).filter((flag) => flag.state === "needs_work"),
    mood_taps: moods || [],
    voice_memos: memos || []
  });
}

async function requireOpenSession(env, sessionId) {
  const sessionRow = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!sessionRow) return { error: jsonResponse({ error: "Not found" }, 404) };
  if (sessionRow.status !== "open") return { error: jsonResponse({ error: "Session is not open" }, 409) };
  return { sessionRow };
}

async function listMoodTaps(env, sessionId) {
  const sessionRow = await env.DB.prepare("SELECT id FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!sessionRow) return jsonResponse({ error: "Not found" }, 404);
  const { results } = await env.DB.prepare(
    "SELECT id, session_id, mood, note, created_at FROM mood_taps WHERE session_id = ? ORDER BY created_at"
  ).bind(sessionId).all();
  return jsonResponse({ mood_taps: results || [] });
}

async function createMoodTap(request, env, sessionId) {
  const open = await requireOpenSession(env, sessionId);
  if (open.error) return open.error;
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!["happy", "okay", "wiped"].includes(body.mood)) {
    return jsonResponse({ error: "mood must be happy, okay, or wiped" }, 400);
  }
  const id = newId("mood");
  await env.DB.prepare(
    "INSERT INTO mood_taps (id, session_id, mood, note, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(id, sessionId, body.mood, body.note != null ? String(body.note) : null, nowIso()).run();
  await audit(env, "mood_tap", "session", sessionId, { mood: body.mood });
  const row = await env.DB.prepare("SELECT * FROM mood_taps WHERE id = ?").bind(id).first();
  return jsonResponse({ mood_tap: row }, 201);
}

async function listVoiceMemos(env, sessionId) {
  const sessionRow = await env.DB.prepare("SELECT id FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!sessionRow) return jsonResponse({ error: "Not found" }, 404);
  const { results } = await env.DB.prepare(
    "SELECT id, session_id, audio_ref, mime_type, duration_sec, transcript, created_at FROM voice_memos WHERE session_id = ? ORDER BY created_at"
  ).bind(sessionId).all();
  return jsonResponse({ voice_memos: results || [] });
}

async function createVoiceMemo(request, env, sessionId) {
  const open = await requireOpenSession(env, sessionId);
  if (open.error) return open.error;
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const transcript = String(body.transcript || "").trim();
  if (!transcript) return jsonResponse({ error: "transcript is required" }, 400);
  const id = newId("memo");
  const duration = body.duration_sec != null && body.duration_sec !== "" ? Number(body.duration_sec) : null;
  await env.DB.prepare(
    `INSERT INTO voice_memos (id, session_id, audio_ref, mime_type, duration_sec, transcript, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    sessionId,
    body.audio_ref != null ? String(body.audio_ref) : null,
    body.mime_type != null ? String(body.mime_type) : null,
    Number.isFinite(duration) ? duration : null,
    transcript,
    nowIso()
  ).run();
  await audit(env, "voice_memo", "session", sessionId, { has_audio: Boolean(body.audio_ref) });
  const row = await env.DB.prepare("SELECT * FROM voice_memos WHERE id = ?").bind(id).first();
  return jsonResponse({ voice_memo: row }, 201);
}

async function writeWordFlag(env, sessionRow, auth, body) {
  const pageNum = Number(body.page_num);
  const wordIndex = Number(body.word_index);
  const undo = Boolean(body.undo);
  const token = await env.DB.prepare(
    "SELECT * FROM page_tokens WHERE book_id = ? AND page_num = ? AND word_index = ?"
  ).bind(sessionRow.book_id, pageNum, wordIndex).first();
  if (!token || token.kind !== "word") return { error: jsonResponse({ error: "Word token not found" }, 404) };

  const existing = await env.DB.prepare(
    "SELECT * FROM word_flags WHERE session_id = ? AND book_id = ? AND page_num = ? AND word_index = ?"
  ).bind(sessionRow.id, sessionRow.book_id, pageNum, wordIndex).first();

  const stamp = nowIso();
  if (body.gap_type != null && !isGapType(body.gap_type)) {
    return { error: jsonResponse({ error: GAP_TYPE_ERROR }, 400) };
  }
  if (!existing) {
    if (undo) return { error: jsonResponse({ error: "Nothing to undo" }, 404) };
    const id = newId("flag");
    const gap = isGapType(body.gap_type) ? body.gap_type : "unknown";
    await env.DB.prepare(
      `INSERT INTO word_flags (id, session_id, book_id, page_num, word_index, word, sentence_context, gap_type, state, flagged_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'needs_work', ?, ?, ?)`
    ).bind(id, sessionRow.id, sessionRow.book_id, pageNum, wordIndex, token.token, token.sentence_text, gap, auth.role, stamp, stamp).run();
    await audit(env, "flag_word", "flag", id, { session_id: sessionRow.id, word: token.token });
    const flag = await env.DB.prepare("SELECT * FROM word_flags WHERE id = ?").bind(id).first();
    return { flag };
  }

  const nextState = undo ? "undone" : "needs_work";
  await env.DB.prepare(
    "UPDATE word_flags SET state = ?, sentence_context = ?, word = ?, updated_at = ? WHERE id = ?"
  ).bind(nextState, token.sentence_text, token.token, stamp, existing.id).run();
  await audit(env, undo ? "undo_flag" : "reflag_word", "flag", existing.id, { session_id: sessionRow.id });
  const flag = await env.DB.prepare("SELECT * FROM word_flags WHERE id = ?").bind(existing.id).first();
  return { flag };
}

async function putFlag(request, env, sessionId, auth) {
  const sessionRow = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!sessionRow) return jsonResponse({ error: "Not found" }, 404);
  if (sessionRow.status !== "open") return jsonResponse({ error: "Session is not open" }, 409);
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  const written = await writeWordFlag(env, sessionRow, auth, body);
  if (written.error) return written.error;
  return jsonResponse({ flag: written.flag });
}

async function patchFlag(request, env, sessionId, flagId) {
  const flag = await env.DB.prepare("SELECT * FROM word_flags WHERE id = ? AND session_id = ?").bind(flagId, sessionId).first();
  if (!flag) return jsonResponse({ error: "Not found" }, 404);
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (!isGapType(body.gap_type)) {
    return jsonResponse({ error: GAP_TYPE_ERROR }, 400);
  }
  await env.DB.prepare("UPDATE word_flags SET gap_type = ?, updated_at = ? WHERE id = ?").bind(body.gap_type, nowIso(), flagId).run();
  await audit(env, "patch_flag", "flag", flagId, { gap_type: body.gap_type });
  const updated = await env.DB.prepare("SELECT * FROM word_flags WHERE id = ?").bind(flagId).first();
  return jsonResponse({ flag: updated });
}

async function getGate(env, trackId) {
  const track = await env.DB.prepare("SELECT * FROM tracks WHERE id = ?").bind(trackId).first();
  if (!track) return jsonResponse({ error: "Not found" }, 404);
  const localDate = localDateInZone(new Date());
  const existingRun = await env.DB.prepare(
    `SELECT id, decision FROM generation_runs WHERE track_id = ? AND local_date = ? AND decision IN ('started', 'generated')`
  ).bind(trackId, localDate).first();
  const latestPublishedBook = await env.DB.prepare(
    "SELECT id, number, title, published_at FROM books WHERE track_id = ? AND status = 'published' ORDER BY number DESC LIMIT 1"
  ).bind(trackId).first();
  let submittedSession = null;
  if (latestPublishedBook) {
    submittedSession = await env.DB.prepare(
      "SELECT id FROM read_sessions WHERE book_id = ? AND status = 'submitted'"
    ).bind(latestPublishedBook.id).first();
  }
  const gate = evaluateGate({ track, localDate, existingRun, latestPublishedBook, submittedSession });
  return jsonResponse({
    track_id: trackId,
    public_label: track.public_label,
    ...gate,
    latest_published_book: latestPublishedBook || null
  });
}

async function audit(env, action, entity, entityId, detail) {
  await env.DB.prepare(
    "INSERT INTO admin_audit (id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(newId("audit"), action, entity, entityId, JSON.stringify(detail || {}), nowIso()).run();
}

function parseJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
