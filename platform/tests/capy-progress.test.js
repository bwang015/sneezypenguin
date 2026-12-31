import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  ADMIN_PASS,
  READER_PASS,
  api,
  createEnv,
  login,
  applyMigrations
} from "./helpers.js";
import { handleRequest } from "../src/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://sneezypenguin.com";

async function corsApi(env, path, { method = "GET", body, origin = SITE, cookie, token, rawBody, extraHeaders = {}, duplex } = {}) {
  const headers = {
    "CF-Connecting-IP": "203.0.113.10",
    Origin: origin,
    ...extraHeaders
  };
  if (cookie) headers.Cookie = `__Host-sp_session=${cookie}`;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers["Content-Type"] = "application/json";
  }
  const init = {
    method,
    headers,
    body: rawBody != null ? rawBody : (body != null ? JSON.stringify(body) : undefined)
  };
  if (duplex) init.duplex = duplex;
  return handleRequest(new Request(`https://read.sneezypenguin.com${path}`, init), env);
}

function streamBody(text) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    }
  });
}

function spySql(env) {
  const sqls = [];
  const original = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => {
    sqls.push(String(sql));
    return original(sql);
  };
  return sqls;
}

function countSql(sqls, pattern) {
  return sqls.filter((sql) => pattern.test(sql)).length;
}

function spyCapyWrites(env) {
  const batchSizes = [];
  const originalBatch = env.DB.batch.bind(env.DB);
  env.DB.batch = async (statements) => {
    batchSizes.push(statements.length);
    return originalBatch(statements);
  };
  return { batchSizes };
}

describe("capy progress APIs", () => {
  let env;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
  });

  it("applies migration 0008 twice and keeps the new tables", () => {
    const db = new DatabaseSync(":memory:");
    applyMigrations(db);
    db.exec(readFileSync(join(root, "migrations/0008_capy_progress.sql"), "utf8"));
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((row) => row.name);
    assert.ok(tables.includes("capy_progress"));
    assert.ok(tables.includes("capy_state"));
    assert.ok(tables.includes("capy_demotions"));
    assert.ok(tables.includes("wp_demotions"));
    const cols = db.prepare("PRAGMA table_info(wp_progress)").all().map((row) => row.name);
    assert.ok(cols.includes("correct_days"));
    assert.ok(cols.includes("got_it_count"));
  });

  it("answers CORS preflight for Capy auth and progress", async () => {
    for (const path of ["/api/capy/auth", "/api/capy/progress"]) {
      const res = await corsApi(env, path, { method: "OPTIONS" });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get("Access-Control-Allow-Origin"), SITE);
      assert.equal(res.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
    }
  });

  it("issues a Capy bearer token, rejects a bad passphrase, and rate limits", async () => {
    const bad = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: "nope" } });
    assert.equal(bad.status, 401);
    const ok = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.ok, true);
    assert.ok(body.token);
    assert.ok(body.expiresAt);
    const lifetimeMs = Date.parse(body.expiresAt) - Date.now();
    assert.ok(lifetimeMs > 20 * 24 * 60 * 60 * 1000);
  });

  it("rate limits Capy auth after repeated bad passphrases", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: "wrong" } });
      assert.equal(res.status, 401);
    }
    const blocked = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    assert.equal(blocked.status, 429);
  });

  it("requires a bearer token for progress GET and POST", async () => {
    const getAnon = await corsApi(env, "/api/capy/progress");
    assert.equal(getAnon.status, 401);
    const postAnon = await corsApi(env, "/api/capy/progress", { method: "POST", body: { items: [{ word: "with", box: 1 }] } });
    assert.equal(postAnon.status, 401);
  });

  it("rejects empty payloads and invalid items with 400", async () => {
    const auth = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    const empty = await corsApi(env, "/api/capy/progress", { method: "POST", token, body: { items: [] } });
    assert.equal(empty.status, 400);
    const badBox = await corsApi(env, "/api/capy/progress", { method: "POST", token, body: { items: [{ word: "with", box: 9 }] } });
    assert.equal(badBox.status, 400);
    const badWord = await corsApi(env, "/api/capy/progress", { method: "POST", token, body: { items: [{ word: "", box: 1 }] } });
    assert.equal(badWord.status, 400);
  });

  it("merges progress without letting a stale device undo a demotion", async () => {
    const auth = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: ADMIN_PASS } });
    const { token } = await auth.json();
    const first = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          word: "with",
          box: 3,
          correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"],
          got_it_count: 3,
          last_seen_at: "2026-12-29T10:00:00.000Z"
        }],
        state: { unlocked_count: 6, stars: 4 }
      }
    });
    assert.equal(first.status, 200);
    const demote = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          word: "with",
          box: 2,
          correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"],
          demoted_on: ["2026-12-30"],
          try_again_count: 1,
          last_seen_at: "2026-12-30T10:00:00.000Z"
        }],
        state: { unlocked_count: 6, stars: 4 }
      }
    });
    const demoteBody = await demote.json();
    assert.equal(demoteBody.progress.with.box, 2);
    const stale = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          word: "with",
          box: 3,
          correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"],
          got_it_count: 3
        }],
        state: { unlocked_count: 5, stars: 2 }
      }
    });
    const staleBody = await stale.json();
    assert.equal(staleBody.progress.with.box, 2);
    assert.equal(staleBody.state.unlocked_count, 6);
    assert.equal(staleBody.state.stars, 4);
    const later = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          word: "with",
          box: 3,
          correct_days: ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-31"],
          demoted_on: ["2026-12-30"],
          got_it_count: 4
        }]
      }
    });
    const laterBody = await later.json();
    assert.equal(laterBody.progress.with.box, 3);
  });

  it("chunks Capy progress writes into D1 batches of 50", async () => {
    const auth = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    const spy = spyCapyWrites(env);
    const items = [];
    for (let i = 0; i < 51; i++) {
      items.push({
        word: "w" + String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26)),
        box: 1,
        got_it_count: 1
      });
    }
    const res = await corsApi(env, "/api/capy/progress", { method: "POST", token, body: { items, state: { unlocked_count: 5, stars: 1 } } });
    assert.equal(res.status, 200);
    assert.ok(spy.batchSizes.every((n) => n <= 50));
    assert.ok(spy.batchSizes.length >= 2);
  });

  it("returns the admin Capy summary and 401 when unauthenticated", async () => {
    const anon = await api(env, "/api/admin/capy/summary");
    assert.equal(anon.status, 401);
    const auth = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: {
        items: [
          { word: "with", box: 3, correct_days: ["2026-12-27", "2026-12-28", "2026-12-29"], got_it_count: 3, last_seen_at: new Date().toISOString() },
          { word: "said", box: 2, correct_days: ["2026-12-28", "2026-12-29"], demoted_on: ["2026-12-30"], try_again_count: 2, hint_count: 1, last_seen_at: new Date().toISOString() }
        ],
        state: { unlocked_count: 6, stars: 3 }
      }
    });
    const admin = await login(env, "admin", ADMIN_PASS);
    const summaryRes = await api(env, "/api/admin/capy/summary", { cookie: admin.cookie });
    assert.equal(summaryRes.status, 200);
    const summary = await summaryRes.json();
    assert.equal(summary.totalTracked, 2);
    assert.equal(summary.mastered.length, 1);
    assert.equal(summary.learningByBox[2].count, 1);
    assert.equal(summary.state.unlocked_count, 6);
    assert.ok(summary.slipped.some((row) => row.word === "said" && row.previous_level === 3));
  });

  it("keeps a Wandering Panda removed day out of the union merge", async () => {
    const auth = await corsApi(env, "/api/wp/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items: [{ hanzi: "护照", correct_days: ["2026-12-24", "2026-12-25", "2026-12-26"], got_it_count: 3 }] }
    });
    await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          hanzi: "护照",
          correct_days: ["2026-12-24", "2026-12-25"],
          removed_days: ["2026-12-26"],
          demoted_on: ["2026-12-27"],
          missed_count: 1
        }]
      }
    });
    const stale = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items: [{ hanzi: "护照", correct_days: ["2026-12-24", "2026-12-25", "2026-12-26"], got_it_count: 3 }] }
    });
    const staleBody = await stale.json();
    assert.deepEqual(staleBody.progress["护照"].correct_days, ["2026-12-24", "2026-12-25"]);
    const later = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items: [{ hanzi: "护照", correct_days: ["2026-12-24", "2026-12-25", "2026-12-28"], removed_days: ["2026-12-26"], demoted_on: ["2026-12-27"] }] }
    });
    const laterBody = await later.json();
    assert.deepEqual(laterBody.progress["护照"].correct_days, ["2026-12-24", "2026-12-25", "2026-12-28"]);
    const admin = await login(env, "admin", ADMIN_PASS);
    const summary = await (await api(env, "/api/admin/wp/summary", { cookie: admin.cookie })).json();
    assert.ok(summary.slipped.some((row) => row.hanzi === "护照" && row.date === "2026-12-27"));
  });

  it("rejects oversized Capy and Wandering Panda progress bodies with 413 and CORS", async () => {
    const auth = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    const oversized = JSON.stringify({ items: [{ word: "with", box: 1 }], pad: "x".repeat(262144) });
    assert.ok(oversized.length > 262144);

    const withLength = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      rawBody: oversized,
      extraHeaders: { "Content-Length": String(oversized.length) }
    });
    assert.equal(withLength.status, 413);
    assert.equal(withLength.headers.get("Access-Control-Allow-Origin"), SITE);
    assert.deepEqual(await withLength.json(), { error: "Payload too large" });

    const noLength = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      rawBody: streamBody(oversized),
      duplex: "half"
    });
    assert.equal(noLength.status, 413);
    assert.equal(noLength.headers.get("Access-Control-Allow-Origin"), SITE);
    assert.deepEqual(await noLength.json(), { error: "Payload too large" });

    const lying = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      rawBody: JSON.stringify({ items: [{ hanzi: "山", got_it_count: 1 }], pad: "y".repeat(262144) }),
      extraHeaders: { "Content-Length": "32" }
    });
    assert.equal(lying.status, 413);
    assert.equal(lying.headers.get("Access-Control-Allow-Origin"), SITE);

    const wpNoLength = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      rawBody: streamBody(JSON.stringify({ items: [{ hanzi: "山" }], pad: "z".repeat(262144) })),
      duplex: "half"
    });
    assert.equal(wpNoLength.status, 413);

    const wpWithLength = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      rawBody: oversized,
      extraHeaders: { "Content-Length": String(oversized.length) }
    });
    assert.equal(wpWithLength.status, 413);

    const normalCapy = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: { items: [{ word: "with", box: 1, got_it_count: 1 }], state: { unlocked_count: 5, stars: 1 } }
    });
    assert.equal(normalCapy.status, 200);
    const normalWp = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items: [{ hanzi: "山", got_it_count: 1 }] }
    });
    assert.equal(normalWp.status, 200);
  });

  it("does not rewrite stored Capy demotion rows on a repeated sync", async () => {
    const auth = await corsApi(env, "/api/capy/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    const payload = {
      items: [{
        word: "said",
        box: 2,
        correct_days: ["2026-12-28", "2026-12-29"],
        demoted_on: ["2026-12-30"],
        try_again_count: 1,
        last_seen_at: "2026-12-30T10:00:00.000Z"
      }],
      state: { unlocked_count: 6, stars: 3 }
    };
    const first = await corsApi(env, "/api/capy/progress", { method: "POST", token, body: payload });
    assert.equal(first.status, 200);
    const sqls = spySql(env);
    const second = await corsApi(env, "/api/capy/progress", { method: "POST", token, body: payload });
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.equal(secondBody.progress.said.box, 2);
    assert.deepEqual(secondBody.progress.said.demoted_on, ["2026-12-30"]);
    assert.equal(countSql(sqls, /INSERT(?: OR IGNORE)? INTO capy_demotions/i), 0);
    assert.equal(countSql(sqls, /UPDATE capy_progress/i), 0);
    const stale = await corsApi(env, "/api/capy/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          word: "said",
          box: 3,
          correct_days: ["2026-12-28", "2026-12-29"],
          got_it_count: 3
        }]
      }
    });
    const staleBody = await stale.json();
    assert.equal(staleBody.progress.said.box, 2);
    const admin = await login(env, "admin", ADMIN_PASS);
    const summary = await (await api(env, "/api/admin/capy/summary", { cookie: admin.cookie })).json();
    assert.equal(summary.slipped.filter((row) => row.word === "said" && row.date === "2026-12-30").length, 1);
  });

  it("does not rewrite stored Wandering Panda demotion rows on a repeated sync", async () => {
    const auth = await corsApi(env, "/api/wp/auth", { method: "POST", body: { passphrase: READER_PASS } });
    const { token } = await auth.json();
    const payload = {
      items: [{
        hanzi: "护照",
        correct_days: ["2026-12-24", "2026-12-25"],
        removed_days: ["2026-12-26"],
        demoted_on: ["2026-12-27"],
        missed_count: 1,
        last_rating: "missed",
        last_seen_at: "2026-12-27T10:00:00.000Z"
      }]
    };
    await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items: [{ hanzi: "护照", correct_days: ["2026-12-24", "2026-12-25", "2026-12-26"], got_it_count: 3 }] }
    });
    const first = await corsApi(env, "/api/wp/progress", { method: "POST", token, body: payload });
    assert.equal(first.status, 200);
    const sqls = spySql(env);
    const second = await corsApi(env, "/api/wp/progress", { method: "POST", token, body: payload });
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.deepEqual(secondBody.progress["护照"].correct_days, ["2026-12-24", "2026-12-25"]);
    assert.equal(secondBody.progress["护照"].missed_count, 1);
    assert.equal(countSql(sqls, /INSERT(?: OR IGNORE)? INTO wp_demotions/i), 0);
    assert.equal(countSql(sqls, /UPDATE wp_progress/i), 0);
    const stale = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items: [{ hanzi: "护照", correct_days: ["2026-12-24", "2026-12-25", "2026-12-26"], got_it_count: 3 }] }
    });
    const staleBody = await stale.json();
    assert.deepEqual(staleBody.progress["护照"].correct_days, ["2026-12-24", "2026-12-25"]);
    const admin = await login(env, "admin", ADMIN_PASS);
    const summary = await (await api(env, "/api/admin/wp/summary", { cookie: admin.cookie })).json();
    assert.equal(summary.slipped.filter((row) => row.hanzi === "护照" && row.date === "2026-12-27").length, 1);
  });
});
