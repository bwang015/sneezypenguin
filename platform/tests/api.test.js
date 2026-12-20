import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_PASS,
  ORIGIN,
  READER_PASS,
  api,
  cookieFrom,
  createEnv,
  login,
  page
} from "./helpers.js";
import { signSession } from "../src/crypto.js";
import { SESSION_SECRET } from "./helpers.js";

describe("reading platform API", () => {
  let env;
  let sqlite;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
    sqlite = created.sqlite;
  });

  it("lets unauthenticated visitors see only the login screen", async () => {
    for (const path of ["/", "/reader", "/admin", "/login"]) {
      const res = await page(env, path);
      const html = await res.text();
      assert.equal(res.status, 200);
      assert.match(html, /Sign in/);
      assert.doesNotMatch(html, /Published books on this shelf/);
      assert.doesNotMatch(html, /Phonics Track/);
      assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow");
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      assert.match(res.headers.get("Content-Security-Policy") || "", /static\.cloudflareinsights\.com/);
    }
    const tracks = await api(env, "/api/tracks");
    assert.equal(tracks.status, 401);
    const health = await api(env, "/api/health");
    assert.equal(health.status, 200);
  });

  it("signs in reader and admin and rejects a bad passphrase", async () => {
    const bad = await login(env, "reader", "nope");
    assert.equal(bad.res.status, 401);

    const reader = await login(env, "reader", READER_PASS);
    assert.equal(reader.res.status, 200);
    assert.equal(reader.data.role, "reader");
    assert.ok(reader.cookie);
    assert.match(reader.res.headers.get("Set-Cookie"), /HttpOnly/);
    assert.match(reader.res.headers.get("Set-Cookie"), /Secure/);
    assert.match(reader.res.headers.get("Set-Cookie"), /SameSite=Strict/);

    const admin = await login(env, "admin", ADMIN_PASS);
    assert.equal(admin.data.role, "admin");
  });

  it("blocks reader accounts from admin APIs and private meta", async () => {
    const reader = await login(env, "reader", READER_PASS);
    const adminTrack = await api(env, "/api/admin/tracks/track-phonics", { cookie: reader.cookie });
    assert.equal(adminTrack.status, 403);

    const tracks = await api(env, "/api/tracks", { cookie: reader.cookie });
    const trackBody = await tracks.json();
    assert.equal(tracks.status, 200);
    assert.equal(trackBody.tracks[0].public_label, "Phonics Track");
    assert.equal(trackBody.tracks[0].private_label, undefined);

    const readerPage = await page(env, "/admin", reader.cookie);
    assert.equal(readerPage.status, 302);
    assert.equal(readerPage.headers.get("Location"), "/reader");
  });

  it("rejects state-changing requests with a bad Origin", async () => {
    const res = await api(env, "/api/auth/login", {
      method: "POST",
      origin: "https://evil.example",
      body: { role: "reader", passphrase: READER_PASS }
    });
    assert.equal(res.status, 403);
  });

  it("allows local Wrangler Origins on loopback hosts", async () => {
    const res = await api(env, "/api/auth/login", {
      method: "POST",
      origin: "http://127.0.0.1:8787",
      body: { role: "reader", passphrase: READER_PASS }
    });
    assert.equal(res.status, 200);
  });

  it("rate limits login attempts per hashed IP", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await api(env, "/api/auth/login", {
        method: "POST",
        ip: "198.51.100.20",
        body: { role: "admin", passphrase: "wrong" }
      });
      assert.equal(res.status, 401);
    }
    const blocked = await api(env, "/api/auth/login", {
      method: "POST",
      ip: "198.51.100.20",
      body: { role: "admin", passphrase: ADMIN_PASS }
    });
    assert.equal(blocked.status, 429);
    const otherIp = await login(env, "admin", ADMIN_PASS);
    assert.equal(otherIp.res.status, 200);
  });

  it("tokenizes pages, fills sentence_context, soft-undos flags, and allows one submitted session", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const created = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 1,
        title: "Sample Book",
        status: "published",
        pages: [{ page_num: 1, text: "The cat sat. A dog ran!" }]
      }
    });
    assert.equal(created.status, 200);
    const bookPayload = await created.json();
    const bookId = bookPayload.book.id;
    const cat = bookPayload.tokens.find((t) => t.token === "cat");
    assert.equal(cat.sentence_text, "The cat sat.");
    assert.equal(cat.kind, "word");

    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: bookId }
    });
    assert.equal(opened.status, 201);
    const sessionId = (await opened.json()).session.id;

    const flagged = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    const flagBody = await flagged.json();
    assert.equal(flagBody.flag.sentence_context, "The cat sat.");
    assert.equal(flagBody.flag.state, "needs_work");
    assert.equal(flagBody.flag.word, "cat");

    const undone = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: cat.word_index, undo: true }
    });
    assert.equal((await undone.json()).flag.state, "undone");

    const gap = await api(env, `/api/admin/sessions/${sessionId}/flags/${flagBody.flag.id}`, {
      method: "PATCH",
      cookie: admin.cookie,
      body: { gap_type: "decoding" }
    });
    assert.equal((await gap.json()).flag.gap_type, "decoding");

    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: { notes: "ok" }
    });
    assert.equal(submitted.status, 200);

    const second = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: bookId }
    });
    assert.equal(second.status, 409);

    const reader = await login(env, "reader", READER_PASS);
    const readerBook = await api(env, `/api/books/${bookId}`, { cookie: reader.cookie });
    const readerPayload = await readerBook.json();
    assert.equal(readerBook.status, 200);
    assert.equal(readerPayload.sessions, undefined);
    assert.equal(readerPayload.session, null);
    assert.deepEqual(readerPayload.flags, []);
    assert.equal(readerPayload.book.pdf_drive_file_id, undefined);
  });

  it("hides draft books from the reader role", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const created = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 2,
        title: "Draft Book",
        status: "draft",
        pages: [{ page_num: 1, text: "Hello." }]
      }
    });
    const bookId = (await created.json()).book.id;
    const reader = await login(env, "reader", READER_PASS);
    const list = await api(env, "/api/tracks/phonics/books", { cookie: reader.cookie });
    const books = (await list.json()).books;
    assert.equal(books.length, 0);
    const one = await api(env, `/api/books/${bookId}`, { cookie: reader.cookie });
    assert.equal(one.status, 404);
  });

  it("reports the daily gate and respects pause plus submitted feedback", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    let gate = await (await api(env, "/api/admin/tracks/track-phonics/gate", { cookie: admin.cookie })).json();
    assert.equal(gate.allowed, true);

    const created = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 1,
        title: "Gate Book",
        status: "published",
        pages: [{ page_num: 1, text: "Go." }]
      }
    });
    const bookId = (await created.json()).book.id;
    gate = await (await api(env, "/api/admin/tracks/track-phonics/gate", { cookie: admin.cookie })).json();
    assert.equal(gate.decision, "skipped_no_feedback");

    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: bookId }
    });
    const sessionId = (await opened.json()).session.id;
    await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: {}
    });
    gate = await (await api(env, "/api/admin/tracks/track-phonics/gate", { cookie: admin.cookie })).json();
    assert.equal(gate.allowed, true);

    await api(env, "/api/admin/tracks/track-phonics", {
      method: "PATCH",
      cookie: admin.cookie,
      body: { generation_paused: true }
    });
    gate = await (await api(env, "/api/admin/tracks/track-phonics/gate", { cookie: admin.cookie })).json();
    assert.equal(gate.decision, "skipped_paused");
  });

  it("rejects a session cookie after SESSION_VERSION changes", async () => {
    const token = await signSession(
      { role: "admin", v: "1", iat: 1, exp: 9999999999 },
      SESSION_SECRET
    );
    env.SESSION_VERSION = "2";
    const res = await api(env, "/api/tracks", { cookie: token });
    assert.equal(res.status, 401);
  });

  it("logs out by clearing the session cookie", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const res = await api(env, "/api/auth/logout", { method: "POST", cookie: admin.cookie });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Set-Cookie"), /Max-Age=0/);
    assert.equal(cookieFrom(res), "");
  });
});
