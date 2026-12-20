import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_PASS,
  READER_PASS,
  WEBHOOK_SECRET,
  WEBHOOK_URL,
  api,
  createCtx,
  createEnv,
  login,
  page
} from "./helpers.js";
import { CONTENT_SECURITY_POLICY } from "../src/http.js";
import { signWebhook, verifyWebhookSignature } from "../src/webhook.js";
import { localDateInZone } from "../src/gate.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function publishSample(env, cookie, number = 1) {
  const created = await api(env, "/api/admin/books", {
    method: "POST",
    cookie,
    body: {
      track_id: "track-phonics",
      number,
      title: "Sample Book " + number,
      status: "published",
      pdf_drive_url: "https://example.test/sample.pdf",
      pages: [
        { page_num: 1, text: "The cat sat. A dog ran!", image_url: "https://example.test/cat.png" },
        { page_num: 2, text: "The sun is hot." }
      ]
    }
  });
  assert.equal(created.status, 200);
  return created.json();
}

describe("phase 2 feedback, reader, and hardening", () => {
  let env;
  let sqlite;
  let originalFetch;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
    sqlite = created.sqlite;
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("applies the 0003 feedback migration", () => {
    const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
    assert.ok(tables.includes("mood_taps"));
    assert.ok(tables.includes("voice_memos"));
    assert.ok(tables.includes("webhook_deliveries"));
    const columns = sqlite.prepare("PRAGMA table_info(read_sessions)").all().map((row) => row.name);
    assert.ok(columns.includes("idempotency_key"));
    assert.ok(columns.includes("webhook_status"));
    assert.ok(columns.includes("webhook_fired_at"));
    const sql = readFileSync(join(root, "migrations/0003_phase2_feedback.sql"), "utf8");
    assert.match(sql, /mood_taps/);
    assert.match(sql, /voice_memos/);
  });

  it("auth-gates reader.js and admin.js", async () => {
    const anonReader = await page(env, "/reader.js");
    assert.equal(anonReader.status, 401);
    const anonAdmin = await page(env, "/admin.js");
    assert.equal(anonAdmin.status, 401);
    const anonBook = await page(env, "/book-view.js");
    assert.equal(anonBook.status, 401);

    const reader = await login(env, "reader", READER_PASS);
    const readerJs = await page(env, "/reader.js", reader.cookie);
    assert.equal(readerJs.status, 200);
    const readerAdminJs = await page(env, "/admin.js", reader.cookie);
    assert.equal(readerAdminJs.status, 403);

    const admin = await login(env, "admin", ADMIN_PASS);
    const adminReaderJs = await page(env, "/reader.js", admin.cookie);
    assert.equal(adminReaderJs.status, 200);
    const adminJs = await page(env, "/admin.js", admin.cookie);
    assert.equal(adminJs.status, 200);
    const loginJs = await page(env, "/login.js");
    assert.equal(loginJs.status, 200);
  });

  it("sends a CSP header on HTML responses", async () => {
    const res = await page(env, "/login");
    const csp = res.headers.get("Content-Security-Policy");
    assert.equal(csp, CONTENT_SECURITY_POLICY);
    assert.match(csp, /'self'/);
    assert.match(csp, /https:\/\/fonts.googleapis.com/);
    assert.match(csp, /https:\/\/fonts.gstatic.com/);
    assert.match(csp, /https:\/\/static.cloudflareinsights.com/);
    assert.match(csp, /https:\/\/cloudflareinsights.com/);
    const html = await res.text();
    assert.match(html, /129a6f3ca7f748bf9589964afd510221/);
  });

  it("writes book pages and tokens in D1 batches", async () => {
    let batches = 0;
    const originalBatch = env.DB.batch.bind(env.DB);
    env.DB.batch = async (statements) => {
      batches += 1;
      return originalBatch(statements);
    };
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishSample(env, admin.cookie, 1);
    assert.ok(batches >= 1);
    assert.ok(book.tokens.length > 0);
    assert.equal(book.pages.length, 2);
    const tokenCount = sqlite.prepare("SELECT COUNT(*) AS n FROM page_tokens WHERE book_id = ?").get(book.book.id);
    assert.equal(Number(tokenCount.n), book.tokens.length);
  });

  it("flags, undoes, stores gap_type and sentence_context, and records mood plus voice memos", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishSample(env, admin.cookie, 1);
    const cat = book.tokens.find((token) => token.token === "cat");
    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    const sessionId = (await opened.json()).session.id;

    const reused = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    assert.equal(reused.status, 200);
    assert.equal((await reused.json()).session.id, sessionId);

    const flagged = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    const flag = (await flagged.json()).flag;
    assert.equal(flag.state, "needs_work");
    assert.equal(flag.sentence_context, "The cat sat.");

    const undone = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: cat.word_index, undo: true }
    });
    assert.equal((await undone.json()).flag.state, "undone");

    const reflag = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    assert.equal((await reflag.json()).flag.state, "needs_work");

    const gap = await api(env, `/api/admin/sessions/${sessionId}/flags/${flag.id}`, {
      method: "PATCH",
      cookie: admin.cookie,
      body: { gap_type: "vocab" }
    });
    assert.equal((await gap.json()).flag.gap_type, "vocab");

    const mood = await api(env, `/api/admin/sessions/${sessionId}/mood-taps`, {
      method: "POST",
      cookie: admin.cookie,
      body: { mood: "okay", note: "steady" }
    });
    assert.equal(mood.status, 201);
    const moods = await api(env, `/api/admin/sessions/${sessionId}/mood-taps`, { cookie: admin.cookie });
    assert.equal((await moods.json()).mood_taps[0].mood, "okay");

    const memo = await api(env, `/api/admin/sessions/${sessionId}/voice-memos`, {
      method: "POST",
      cookie: admin.cookie,
      body: { transcript: "The cat sat.", duration_sec: 1.5, mime_type: "audio/webm" }
    });
    assert.equal(memo.status, 201);

    const detail = await api(env, `/api/admin/sessions/${sessionId}`, { cookie: admin.cookie });
    const payload = await detail.json();
    assert.equal(detail.status, 200);
    assert.equal(payload.active_flags.length, 1);
    assert.equal(payload.active_flags[0].sentence_context, "The cat sat.");
    assert.equal(payload.active_flags[0].gap_type, "vocab");
    assert.equal(payload.mood_taps.length, 1);
    assert.equal(payload.voice_memos.length, 1);
    assert.equal(payload.voice_memos[0].transcript, "The cat sat.");

    const reader = await login(env, "reader", READER_PASS);
    const readerBook = await api(env, `/api/books/${book.book.id}`, { cookie: reader.cookie });
    const readerPayload = await readerBook.json();
    assert.equal(readerPayload.sessions, undefined);
    assert.equal(readerPayload.session.id, sessionId);
    assert.equal(readerPayload.flags.some((flag) => flag.word === "cat" && flag.state === "needs_work"), true);
    assert.equal(readerPayload.tokens.some((token) => token.token === "cat"), true);
    assert.equal(readerPayload.book.pdf_drive_url, "https://example.test/sample.pdf");
  });

  it("skips the webhook when secrets are unset and keeps submit idempotent", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishSample(env, admin.cookie, 1);
    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    const sessionId = (await opened.json()).session.id;
    const first = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: {}
    });
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstBody.webhook.status, "skipped_unconfigured");

    const second = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: {}
    });
    const secondBody = await second.json();
    assert.equal(second.status, 200);
    assert.equal(secondBody.idempotent, true);
    assert.equal(secondBody.webhook.replayed, true);
  });

  it("signs the webhook, honors Idempotency-Key, and enforces the LA daily cap", async () => {
    env.BOOK_GEN_WEBHOOK_URL = WEBHOOK_URL;
    env.BOOK_GEN_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response("ok", { status: 200 });
    };

    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishSample(env, admin.cookie, 1);
    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    const sessionId = (await opened.json()).session.id;
    const cat = book.tokens.find((token) => token.token === "cat");
    await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: cat.word_index, gap_type: "decoding" }
    });
    await api(env, `/api/admin/sessions/${sessionId}/mood-taps`, {
      method: "POST",
      cookie: admin.cookie,
      body: { mood: "happy" }
    });

    const ctx = createCtx();
    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      headers: { "Idempotency-Key": "test-submit-1" },
      body: {},
      ctx
    });
    const submittedBody = await submitted.json();
    assert.equal(submitted.status, 200);
    assert.equal(submittedBody.webhook.status, "queued");
    await ctx.flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, WEBHOOK_URL);
    const headers = calls[0].init.headers;
    const rawBody = calls[0].init.body;
    const payload = JSON.parse(rawBody);
    assert.equal(payload.event, "read_session.submitted");
    assert.equal(payload.sessionId, sessionId);
    assert.equal(payload.trackSlug, "phonics");
    assert.equal(payload.localDate, localDateInZone(new Date()));
    assert.equal(payload.idempotencyKey, "test-submit-1");
    assert.equal(payload.flaggedWordsCount, 1);
    assert.equal(payload.moodTaps.length, 1);
    const ok = await verifyWebhookSignature({
      secret: WEBHOOK_SECRET,
      timestamp: headers["X-SP-Timestamp"],
      body: rawBody,
      signatureHeader: headers["X-SP-Signature"]
    });
    assert.equal(ok, true);
    const expected = await signWebhook({
      secret: WEBHOOK_SECRET,
      timestamp: headers["X-SP-Timestamp"],
      body: rawBody
    });
    assert.equal(headers["X-SP-Signature"], expected);
    assert.match(headers["X-SP-Signature"], /^t=\d{10},v1=[0-9a-f]{64}$/);
    assert.match(String(headers["X-SP-Timestamp"]), /^\d{10}$/);
    assert.equal(headers["X-SP-Signature"].startsWith("t=" + headers["X-SP-Timestamp"] + ",v1="), true);
    assert.equal(headers["X-SP-Idempotency-Key"], "test-submit-1");

    const replay = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      headers: { "Idempotency-Key": "test-submit-1" },
      body: {}
    });
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).idempotent, true);
    assert.equal(calls.length, 1);

    const book2 = await publishSample(env, admin.cookie, 2);
    const opened2 = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book2.book.id }
    });
    const session2 = (await opened2.json()).session.id;
    const cap = await api(env, `/api/admin/sessions/${session2}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: {}
    });
    const capBody = await cap.json();
    assert.equal(cap.status, 200);
    assert.equal(capBody.webhook.status, "skipped_daily_cap");
    assert.equal(calls.length, 1);
  });

  it("skips the webhook when generation is paused", async () => {
    env.BOOK_GEN_WEBHOOK_URL = WEBHOOK_URL;
    env.BOOK_GEN_WEBHOOK_SECRET = WEBHOOK_SECRET;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response("ok", { status: 200 });
    };
    const admin = await login(env, "admin", ADMIN_PASS);
    await api(env, "/api/admin/tracks/track-phonics", {
      method: "PATCH",
      cookie: admin.cookie,
      body: { generation_paused: true }
    });
    const book = await publishSample(env, admin.cookie, 1);
    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    const sessionId = (await opened.json()).session.id;
    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: {}
    });
    assert.equal((await submitted.json()).webhook.status, "skipped_paused");
    assert.equal(calls, 0);
  });
});
