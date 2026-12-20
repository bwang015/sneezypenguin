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
import { tokenizePage } from "./tokenize.js";

const STATIC_EXT = /\.(css|js|svg|png|ico|woff2?|map|txt)$/i;

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (err) {
      console.error(JSON.stringify({ msg: "unhandled", error: String(err && err.message ? err.message : err) }));
      const url = new URL(request.url);
      if (url.pathname.startsWith("/api/")) {
        return jsonResponse({ error: "Server error" }, 500);
      }
      return htmlResponse("<!DOCTYPE html><title>Error</title><p>Something went wrong.</p>", 500);
    }
  }
};

export async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path.startsWith("/api/")) {
    return handleApi(request, env, path);
  }
  return handlePage(request, env, path);
}

async function handleApi(request, env, path) {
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
    const response = await handleAdminApi(request, env, path, session);
    return withRefresh(response, session, env);
  }

  const response = await handleAuthedApi(request, env, path, session);
  return withRefresh(response, session, env);
}

async function handlePage(request, env, path) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  if (STATIC_EXT.test(path) || path.startsWith("/css/") || path.startsWith("/js/")) {
    return serveAsset(request, env, path, false);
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

  if (path === "/" ) {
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

  match = path.match(/^\/api\/books\/([^/]+)$/);
  if (match && request.method === "GET") {
    return getBook(env, match[1], session);
  }

  return jsonResponse({ error: "Not found" }, 404);
}

async function handleAdminApi(request, env, path, session) {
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

  match = path.match(/^\/api\/admin\/books\/([^/]+)$/);
  if (match && request.method === "PATCH") {
    return patchBook(request, env, match[1]);
  }

  if (path === "/api/admin/sessions" && request.method === "POST") {
    return createSession(request, env, session);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/submit$/);
  if (match && request.method === "POST") {
    return submitSession(request, env, match[1], session);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/flags$/);
  if (match && request.method === "PUT") {
    return putFlag(request, env, match[1], session);
  }

  match = path.match(/^\/api\/admin\/sessions\/([^/]+)\/flags\/([^/]+)$/);
  if (match && request.method === "PATCH") {
    return patchFlag(request, env, match[1], match[2]);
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

async function serveAsset(request, env, path, gated) {
  if (gated) return jsonResponse({ error: "Unauthorized" }, 401);
  const asset = await fetchAsset(request, env, path);
  const headers = new Headers(asset.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(asset.body, { status: asset.status, headers });
}

async function fetchAsset(request, env, path) {
  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
    return new Response("Missing asset binding", { status: 500 });
  }
  const url = new URL(path, request.url);
  return env.ASSETS.fetch(new Request(url, { method: "GET" }));
}

async function getBook(env, bookId, session) {
  const book = await env.DB.prepare("SELECT * FROM books WHERE id = ?").bind(bookId).first();
  if (!book) return jsonResponse({ error: "Not found" }, 404);
  if (session.role !== "admin" && book.status !== "published") {
    return jsonResponse({ error: "Not found" }, 404);
  }
  const { results: pages } = await env.DB.prepare(
    "SELECT book_id, page_num, image_url, text FROM book_pages WHERE book_id = ? ORDER BY page_num"
  ).bind(bookId).all();
  const { results: tokens } = await env.DB.prepare(
    "SELECT book_id, page_num, word_index, token, kind, sentence_index, sentence_text, is_sight_target FROM page_tokens WHERE book_id = ? ORDER BY page_num, word_index"
  ).bind(bookId).all();

  const payload = {
    book: {
      id: book.id,
      track_id: book.track_id,
      number: book.number,
      title: book.title,
      status: book.status,
      published_at: book.published_at
    },
    pages: pages || [],
    tokens: tokens || []
  };

  if (session.role === "admin") {
    payload.book.level_snapshot = book.level_snapshot;
    payload.book.pdf_drive_url = book.pdf_drive_url;
    payload.book.pdf_drive_file_id = book.pdf_drive_file_id;
    payload.book.source = book.source;
    payload.book.created_at = book.created_at;
    const { results: sessions } = await env.DB.prepare(
      "SELECT id, book_id, track_id, status, rubric_json, notes, started_at, completed_at, submitted_by FROM read_sessions WHERE book_id = ? ORDER BY started_at"
    ).bind(bookId).all();
    payload.sessions = sessions || [];
    const { results: flags } = await env.DB.prepare(
      "SELECT id, session_id, book_id, page_num, word_index, word, sentence_context, gap_type, state, flagged_by, created_at, updated_at FROM word_flags WHERE book_id = ?"
    ).bind(bookId).all();
    payload.flags = flags || [];
  }

  return jsonResponse(payload);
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

async function createBook(request, env) {
  let body;
  try {
    body = await readJson(request);
  } catch {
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
  const id = body.id || newId("book");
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
      body.pdf_drive_url || null,
      body.pdf_drive_file_id || null,
      status,
      source,
      publishedAt,
      created
    ).run();
  } catch {
    return jsonResponse({ error: "Book number already exists on this track" }, 409);
  }
  await replacePages(env, id, Array.isArray(body.pages) ? body.pages : []);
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
  await env.DB.prepare(
    `UPDATE books SET title = ?, status = ?, published_at = ?, pdf_drive_url = ?, pdf_drive_file_id = ?, level_snapshot = ? WHERE id = ?`
  ).bind(
    title,
    status,
    publishedAt,
    body.pdf_drive_url !== undefined ? body.pdf_drive_url : book.pdf_drive_url,
    body.pdf_drive_file_id !== undefined ? body.pdf_drive_file_id : book.pdf_drive_file_id,
    body.level_snapshot != null ? Number(body.level_snapshot) : book.level_snapshot,
    bookId
  ).run();
  if (Array.isArray(body.pages)) {
    await replacePages(env, bookId, body.pages);
  }
  await audit(env, "patch_book", "book", bookId, { status });
  return getBook(env, bookId, { role: "admin" });
}

async function replacePages(env, bookId, pages) {
  await env.DB.prepare("DELETE FROM page_tokens WHERE book_id = ?").bind(bookId).run();
  await env.DB.prepare("DELETE FROM book_pages WHERE book_id = ?").bind(bookId).run();
  for (const page of pages) {
    const pageNum = Number(page.page_num);
    if (!Number.isInteger(pageNum) || pageNum < 1) continue;
    const text = String(page.text || "");
    await env.DB.prepare(
      "INSERT INTO book_pages (book_id, page_num, image_url, text) VALUES (?, ?, ?, ?)"
    ).bind(bookId, pageNum, page.image_url || null, text).run();
    const tokens = tokenizePage(text);
    for (const token of tokens) {
      await env.DB.prepare(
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
      ).run();
    }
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
  const id = newId("session");
  await env.DB.prepare(
    `INSERT INTO read_sessions (id, book_id, track_id, status, rubric_json, notes, started_at, completed_at, submitted_by)
     VALUES (?, ?, ?, 'open', NULL, NULL, ?, NULL, NULL)`
  ).bind(id, book.id, book.track_id, nowIso()).run();
  await audit(env, "create_session", "session", id, { book_id: book.id, by: session.role });
  const row = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(id).first();
  return jsonResponse({ session: row }, 201);
}

async function submitSession(request, env, sessionId, auth) {
  const row = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  if (!row) return jsonResponse({ error: "Not found" }, 404);
  if (row.status === "submitted") return jsonResponse({ error: "Session already submitted" }, 409);
  const existing = await env.DB.prepare(
    "SELECT id FROM read_sessions WHERE book_id = ? AND status = 'submitted'"
  ).bind(row.book_id).first();
  if (existing) return jsonResponse({ error: "This book already has a submitted session" }, 409);
  let body = {};
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  try {
    await env.DB.prepare(
      `UPDATE read_sessions SET status = 'submitted', rubric_json = ?, notes = ?, completed_at = ?, submitted_by = ? WHERE id = ?`
    ).bind(
      body.rubric_json != null ? JSON.stringify(body.rubric_json) : row.rubric_json,
      body.notes != null ? String(body.notes) : row.notes,
      nowIso(),
      auth.role,
      sessionId
    ).run();
  } catch {
    return jsonResponse({ error: "This book already has a submitted session" }, 409);
  }
  await audit(env, "submit_session", "session", sessionId, { book_id: row.book_id });
  const updated = await env.DB.prepare("SELECT * FROM read_sessions WHERE id = ?").bind(sessionId).first();
  return jsonResponse({ session: updated });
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
  const pageNum = Number(body.page_num);
  const wordIndex = Number(body.word_index);
  const undo = Boolean(body.undo);
  const token = await env.DB.prepare(
    "SELECT * FROM page_tokens WHERE book_id = ? AND page_num = ? AND word_index = ?"
  ).bind(sessionRow.book_id, pageNum, wordIndex).first();
  if (!token || token.kind !== "word") return jsonResponse({ error: "Word token not found" }, 404);

  const existing = await env.DB.prepare(
    "SELECT * FROM word_flags WHERE session_id = ? AND book_id = ? AND page_num = ? AND word_index = ?"
  ).bind(sessionId, sessionRow.book_id, pageNum, wordIndex).first();

  const stamp = nowIso();
  if (!existing) {
    if (undo) return jsonResponse({ error: "Nothing to undo" }, 404);
    const id = newId("flag");
    const gap = ["decoding", "vocab", "unknown"].includes(body.gap_type) ? body.gap_type : "unknown";
    await env.DB.prepare(
      `INSERT INTO word_flags (id, session_id, book_id, page_num, word_index, word, sentence_context, gap_type, state, flagged_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'needs_work', ?, ?, ?)`
    ).bind(id, sessionId, sessionRow.book_id, pageNum, wordIndex, token.token, token.sentence_text, gap, auth.role, stamp, stamp).run();
    await audit(env, "flag_word", "flag", id, { session_id: sessionId, word: token.token });
    const flag = await env.DB.prepare("SELECT * FROM word_flags WHERE id = ?").bind(id).first();
    return jsonResponse({ flag });
  }

  const nextState = undo ? "undone" : "needs_work";
  await env.DB.prepare(
    "UPDATE word_flags SET state = ?, sentence_context = ?, word = ?, updated_at = ? WHERE id = ?"
  ).bind(nextState, token.sentence_text, token.token, stamp, existing.id).run();
  await audit(env, undo ? "undo_flag" : "reflag_word", "flag", existing.id, { session_id: sessionId });
  const flag = await env.DB.prepare("SELECT * FROM word_flags WHERE id = ?").bind(existing.id).first();
  return jsonResponse({ flag });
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
  if (!["decoding", "vocab", "unknown"].includes(body.gap_type)) {
    return jsonResponse({ error: "gap_type must be decoding, vocab, or unknown" }, 400);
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
