import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_PASS,
  WEBHOOK_SECRET,
  WEBHOOK_URL,
  api,
  createCtx,
  createEnv,
  login,
  page
} from "./helpers.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const GAP_TYPES = ["reminder", "decoding", "guessed", "sight_word", "vocab", "unknown"];
const GAP_LABELS = [
  ["unknown", "Unknown"],
  ["reminder", "Needed a reminder"],
  ["decoding", "Sounding out"],
  ["guessed", "Guessed / swapped"],
  ["sight_word", "Sight word"],
  ["vocab", "Vocab / meaning"]
];

function applyMigrationsThrough0005(sqlite) {
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(readFileSync(join(root, "migrations/0001_initial.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0002_seed_tracks.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0003_phase2_feedback.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0004_page_media.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0005_sight_word_track.sql"), "utf8"));
}

function seedFlagParents(sqlite) {
  sqlite.exec(`
    INSERT INTO books (id, track_id, number, title, status, source, published_at, created_at)
    VALUES ('book-gap', 'track-phonics', 1, 'Gap Book', 'published', 'manual', '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z');
    INSERT INTO read_sessions (id, book_id, track_id, status, started_at)
    VALUES ('session-gap', 'book-gap', 'track-phonics', 'open', '2026-12-20T00:00:00.000Z');
  `);
}

function insertFlag(sqlite, row) {
  sqlite.prepare(`
    INSERT INTO word_flags (
      id, session_id, book_id, page_num, word_index, word, sentence_context,
      gap_type, state, flagged_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.id,
    row.session_id,
    row.book_id,
    row.page_num,
    row.word_index,
    row.word,
    row.sentence_context,
    row.gap_type,
    row.state,
    row.flagged_by,
    row.created_at,
    row.updated_at
  );
}

async function publishSample(env, cookie, number = 1) {
  const created = await api(env, "/api/admin/books", {
    method: "POST",
    cookie,
    body: {
      track_id: "track-phonics",
      number,
      title: "Sample Book " + number,
      status: "published",
      pages: [
        { page_num: 1, text: "The cat sat. A dog ran!" },
        { page_num: 2, text: "The sun is hot." }
      ]
    }
  });
  assert.equal(created.status, 200);
  return created.json();
}

describe("expanded gap types and admin card cleanup", () => {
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

  it("rebuilds word_flags in migration 0006 and keeps every existing row", () => {
    const db = new DatabaseSync(":memory:");
    applyMigrationsThrough0005(db);
    seedFlagParents(db);
    const existing = [
      {
        id: "flag-decoding",
        session_id: "session-gap",
        book_id: "book-gap",
        page_num: 1,
        word_index: 1,
        word: "cat",
        sentence_context: "The cat sat.",
        gap_type: "decoding",
        state: "needs_work",
        flagged_by: "admin",
        created_at: "2026-12-20T01:00:00.000Z",
        updated_at: "2026-12-20T01:05:00.000Z"
      },
      {
        id: "flag-vocab",
        session_id: "session-gap",
        book_id: "book-gap",
        page_num: 1,
        word_index: 4,
        word: "dog",
        sentence_context: "A dog ran!",
        gap_type: "vocab",
        state: "undone",
        flagged_by: "reader",
        created_at: "2026-12-20T01:10:00.000Z",
        updated_at: "2026-12-20T01:11:00.000Z"
      },
      {
        id: "flag-unknown",
        session_id: "session-gap",
        book_id: "book-gap",
        page_num: 2,
        word_index: 1,
        word: "sun",
        sentence_context: "The sun is hot.",
        gap_type: "unknown",
        state: "needs_work",
        flagged_by: null,
        created_at: "2026-12-20T01:20:00.000Z",
        updated_at: "2026-12-20T01:20:00.000Z"
      }
    ];
    existing.forEach((row) => insertFlag(db, row));
    const before = db.prepare("SELECT * FROM word_flags ORDER BY id").all();
    assert.equal(before.length, 3);

    const migrationSql = readFileSync(join(root, "migrations/0006_expand_gap_types.sql"), "utf8");
    assert.doesNotMatch(migrationSql, /BEGIN TRANSACTION/);
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(migrationSql);

    const after = db.prepare("SELECT * FROM word_flags ORDER BY id").all();
    assert.deepEqual(after, before);
    const tableSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'word_flags'").get().sql;
    assert.match(tableSql, /CHECK \(gap_type IN \('reminder', 'decoding', 'guessed', 'sight_word', 'vocab', 'unknown'\)\)/);
    const indexes = db.prepare("PRAGMA index_list(word_flags)").all();
    assert.equal(indexes.some((row) => row.origin === "pk" && row.unique === 1), true);
    assert.equal(indexes.some((row) => row.origin === "u" && row.unique === 1), true);
    const uniqueCols = db.prepare("PRAGMA index_info(sqlite_autoindex_word_flags_2)").all().map((row) => row.name);
    assert.deepEqual(uniqueCols, ["session_id", "book_id", "page_num", "word_index"]);
    const fks = db.prepare("PRAGMA foreign_key_list(word_flags)").all();
    assert.equal(fks.some((row) => row.table === "read_sessions" && row.from === "session_id"), true);
    assert.equal(fks.some((row) => row.table === "books" && row.from === "book_id"), true);
    assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);

    GAP_TYPES.forEach((gap, index) => {
      insertFlag(db, {
        id: "flag-new-" + gap,
        session_id: "session-gap",
        book_id: "book-gap",
        page_num: 3,
        word_index: index,
        word: "word" + index,
        sentence_context: "A sample sentence.",
        gap_type: gap,
        state: "needs_work",
        flagged_by: "admin",
        created_at: "2026-12-20T02:00:00.000Z",
        updated_at: "2026-12-20T02:00:00.000Z"
      });
      db.prepare("UPDATE word_flags SET gap_type = ?, updated_at = ? WHERE id = ?").run(
        gap,
        "2026-12-20T02:01:00.000Z",
        "flag-decoding"
      );
      assert.equal(db.prepare("SELECT gap_type FROM word_flags WHERE id = ?").get("flag-decoding").gap_type, gap);
    });

    assert.throws(() => {
      insertFlag(db, {
        id: "flag-bad",
        session_id: "session-gap",
        book_id: "book-gap",
        page_num: 4,
        word_index: 0,
        word: "bad",
        sentence_context: "A sample sentence.",
        gap_type: "not-a-gap",
        state: "needs_work",
        flagged_by: "admin",
        created_at: "2026-12-20T02:00:00.000Z",
        updated_at: "2026-12-20T02:00:00.000Z"
      });
    });
    assert.throws(() => {
      db.prepare("UPDATE word_flags SET gap_type = ? WHERE id = ?").run("mystery", "flag-vocab");
    });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM word_flags").get().n, 9);
  });

  it("accepts all 6 gap_type values, defaults omitted flags to unknown, and rejects invalid values", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishSample(env, admin.cookie, 1);
    const words = book.tokens.filter((token) => token.kind === "word");
    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    const sessionId = (await opened.json()).session.id;

    const omitted = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: words[0].page_num, word_index: words[0].word_index }
    });
    assert.equal(omitted.status, 200);
    assert.equal((await omitted.json()).flag.gap_type, "unknown");

    for (let i = 0; i < GAP_TYPES.length; i += 1) {
      const token = words[i + 1] || words[i];
      const created = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
        method: "PUT",
        cookie: admin.cookie,
        body: { page_num: token.page_num, word_index: token.word_index, gap_type: GAP_TYPES[i] }
      });
      assert.equal(created.status, 200);
      const flag = (await created.json()).flag;
      assert.equal(flag.gap_type, GAP_TYPES[i]);
      const patched = await api(env, `/api/admin/sessions/${sessionId}/flags/${flag.id}`, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { gap_type: GAP_TYPES[(i + 1) % GAP_TYPES.length] }
      });
      assert.equal(patched.status, 200);
      assert.equal((await patched.json()).flag.gap_type, GAP_TYPES[(i + 1) % GAP_TYPES.length]);
    }

    const invalidCreate = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: admin.cookie,
      body: { page_num: words[0].page_num, word_index: words[0].word_index, gap_type: "mystery" }
    });
    assert.equal(invalidCreate.status, 400);

    const firstFlag = sqlite.prepare("SELECT id FROM word_flags WHERE session_id = ? ORDER BY created_at LIMIT 1").get(sessionId);
    const invalidPatch = await api(env, `/api/admin/sessions/${sessionId}/flags/${firstFlag.id}`, {
      method: "PATCH",
      cookie: admin.cookie,
      body: { gap_type: "mystery" }
    });
    assert.equal(invalidPatch.status, 400);
  });

  it("includes each flag gap_type in the session submit webhook payload", async () => {
    env.BOOK_GEN_WEBHOOK_URL = WEBHOOK_URL;
    env.BOOK_GEN_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response("ok", { status: 200 });
    };

    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishSample(env, admin.cookie, 2);
    const words = book.tokens.filter((token) => token.kind === "word");
    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    const sessionId = (await opened.json()).session.id;

    for (let i = 0; i < GAP_TYPES.length; i += 1) {
      const token = words[i];
      const flagged = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
        method: "PUT",
        cookie: admin.cookie,
        body: { page_num: token.page_num, word_index: token.word_index, gap_type: GAP_TYPES[i] }
      });
      assert.equal(flagged.status, 200);
    }

    const ctx = createCtx();
    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: {},
      ctx
    });
    assert.equal(submitted.status, 200);
    await ctx.flush();
    assert.equal(calls.length, 1);
    const payload = JSON.parse(calls[0].init.body);
    assert.equal(payload.flaggedWordsCount, GAP_TYPES.length);
    const sent = payload.flaggedWords.map((flag) => flag.gap_type).sort();
    assert.deepEqual(sent, [...GAP_TYPES].sort());
  });

  it("shows all 6 Admin gap-type labels, hides removed cards, and puts Books at the top", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const adminHtml = await (await page(env, "/admin", admin.cookie)).text();
    const adminJs = await (await page(env, "/admin.js", admin.cookie)).text();

    assert.doesNotMatch(adminHtml, /Publish a book/);
    assert.doesNotMatch(adminHtml, /Daily gate/);
    assert.doesNotMatch(adminHtml, /Track settings/);
    assert.doesNotMatch(adminHtml, /id="book-form"/);
    assert.doesNotMatch(adminHtml, /id="quick-test-book"/);
    assert.doesNotMatch(adminHtml, /id="gate-status"/);
    assert.doesNotMatch(adminHtml, /id="gate-dl"/);
    assert.doesNotMatch(adminHtml, /id="track-form"/);
    assert.doesNotMatch(adminHtml, /id="difficulty-level"/);
    assert.doesNotMatch(adminHtml, /id="active-patterns"/);
    assert.doesNotMatch(adminHtml, /id="generation-paused"/);
    assert.match(adminHtml, /Word bank/);
    assert.match(adminHtml, /Flagged words/);
    assert.match(adminHtml, /129a6f3ca7f748bf9589964afd510221/);

    const viewAsAt = adminHtml.indexOf("<h2>View as…</h2>");
    const booksAt = adminHtml.indexOf("<h2>Books</h2>");
    const sessionAt = adminHtml.indexOf("<h2>Session</h2>");
    const wordBankAt = adminHtml.indexOf("<h2>Word bank</h2>");
    assert.ok(viewAsAt > 0 && booksAt > viewAsAt);
    assert.ok(sessionAt > booksAt);
    assert.ok(wordBankAt > sessionAt);

    assert.doesNotMatch(adminJs, /loadGate/);
    assert.doesNotMatch(adminJs, /fillTrack/);
    assert.doesNotMatch(adminJs, /book-form/);
    assert.doesNotMatch(adminJs, /quick-test-book/);
    assert.doesNotMatch(adminJs, /gate-status/);
    assert.doesNotMatch(adminJs, /gate-dl/);
    assert.doesNotMatch(adminJs, /track-form/);
    assert.doesNotMatch(adminJs, /difficulty-level/);
    assert.doesNotMatch(adminJs, /active-patterns/);
    assert.doesNotMatch(adminJs, /generation-paused/);
    GAP_LABELS.forEach(([value, label]) => {
      assert.match(adminJs, new RegExp(`\\["${value}", "${label.replace("/", "\\/")}"\\]`));
    });
    assert.match(adminJs, /flag\.gap_type \|\| "unknown"/);

    const created = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 8,
        title: "Programmatic Book",
        status: "published",
        pages: [{ page_num: 1, text: "The cat sat." }]
      }
    });
    assert.equal(created.status, 200);
    const track = await api(env, "/api/admin/tracks/track-phonics", { cookie: admin.cookie });
    assert.equal(track.status, 200);
    const trackBody = await track.json();
    assert.equal(trackBody.track.id, "track-phonics");
    const patched = await api(env, "/api/admin/tracks/track-phonics", {
      method: "PATCH",
      cookie: admin.cookie,
      body: { difficulty_level: 2 }
    });
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).track.difficulty_level, 2);
    const gate = await api(env, "/api/admin/tracks/track-phonics/gate", { cookie: admin.cookie });
    assert.equal(gate.status, 200);
    const gateBody = await gate.json();
    assert.equal(typeof gateBody.allowed, "boolean");
    assert.equal(gateBody.track_id, "track-phonics");
  });
});
