import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  ADMIN_PASS,
  ORIGIN,
  READER_PASS,
  api,
  createEnv,
  login
} from "./helpers.js";
import { handleRequest } from "../src/index.js";
import { applyMigrations } from "./helpers.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://sneezypenguin.com";

function spyProgressWrites(env) {
  const batchSizes = [];
  let writeRunsOutsideBatch = 0;
  let inBatch = false;
  const originalBatch = env.DB.batch.bind(env.DB);
  const originalPrepare = env.DB.prepare.bind(env.DB);

  function wrapStmt(stmt, sql) {
    return {
      bind(...args) {
        return wrapStmt(stmt.bind(...args), sql);
      },
      first() {
        return stmt.first();
      },
      all() {
        return stmt.all();
      },
      async run() {
        if (!inBatch && /wp_progress/i.test(sql) && /^\s*(INSERT|UPDATE)/i.test(sql)) {
          writeRunsOutsideBatch += 1;
        }
        return stmt.run();
      }
    };
  }

  env.DB.prepare = (sql) => wrapStmt(originalPrepare(sql), sql);
  env.DB.batch = async (statements) => {
    batchSizes.push(statements.length);
    inBatch = true;
    try {
      return await originalBatch(statements);
    } finally {
      inBatch = false;
    }
  };

  return {
    batchSizes,
    get writeRunsOutsideBatch() {
      return writeRunsOutsideBatch;
    }
  };
}

async function corsApi(env, path, { method = "GET", body, origin = SITE, cookie, token, headers: extra = {} } = {}) {
  const headers = {
    "CF-Connecting-IP": "203.0.113.10",
    Origin: origin,
    ...extra
  };
  if (cookie) headers.Cookie = `__Host-sp_session=${cookie}`;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers["Content-Type"] = "application/json";
  }
  return handleRequest(new Request(`https://read.sneezypenguin.com${path}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined
  }), env);
}

describe("dynamic sight words and wandering panda APIs", () => {
  let env;
  let sqlite;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
    sqlite = created.sqlite;
  });

  it("applies migration 0007 twice without dropping tables", () => {
    const db = new DatabaseSync(":memory:");
    applyMigrations(db);
    db.exec(readFileSync(join(root, "migrations/0007_capy_and_wandering_panda.sql"), "utf8"));
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((row) => row.name);
    assert.ok(tables.includes("capy_sight_words"));
    assert.ok(tables.includes("wp_words"));
    assert.ok(tables.includes("wp_progress"));
  });

  it("answers CORS preflight for public cross-origin routes", async () => {
    for (const path of ["/api/capy/sight-words", "/api/wp/auth", "/api/wp/deck", "/api/wp/progress"]) {
      const res = await corsApi(env, path, { method: "OPTIONS" });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get("Access-Control-Allow-Origin"), SITE);
      assert.equal(res.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
      assert.equal(res.headers.get("Access-Control-Allow-Headers"), "Content-Type, Authorization");
      assert.equal(res.headers.get("Access-Control-Max-Age"), "86400");
      assert.equal(res.headers.get("Vary"), "Origin");
    }
  });

  it("lets the public site read an empty Capy sight-word deck", async () => {
    const res = await corsApi(env, "/api/capy/sight-words");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), SITE);
    assert.equal(res.headers.get("Vary"), "Origin");
    assert.equal(res.headers.get("Cache-Control"), "public, max-age=60");
    const body = await res.json();
    assert.equal(body.version, "empty");
    assert.deepEqual(body.words, []);
    assert.deepEqual(body.removed, []);
  });

  it("lets admin add, hide, and list Capy sight words", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const created = await api(env, "/api/admin/sight-words", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        items: [{ word: "  Because ", priority: 4, source: "manual" }],
        add: ["said", { word: "please", priority: 2 }],
        remove: ["with"]
      }
    });
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    assert.equal(createdBody.ok, true);
    assert.equal(createdBody.count, 4);

    const listed = await api(env, "/api/admin/sight-words", { cookie: admin.cookie });
    const listedBody = await listed.json();
    assert.equal(listed.status, 200);
    assert.equal(listedBody.items[0].word, "because");
    assert.equal(listedBody.items.find((row) => row.word === "with").active, 0);

    const pub = await corsApi(env, "/api/capy/sight-words");
    const deck = await pub.json();
    assert.deepEqual(deck.words.map((row) => row.word), ["because", "please", "said"]);
    assert.deepEqual(deck.removed, ["with"]);
    assert.notEqual(deck.version, "empty");

    const hidden = await api(env, "/api/admin/sight-words/Said", {
      method: "DELETE",
      cookie: admin.cookie
    });
    assert.equal(hidden.status, 200);
    assert.deepEqual(await hidden.json(), { ok: true, word: "said", active: 0 });
  });

  it("keeps admin sight-word writes behind admin session and Origin", async () => {
    const reader = await login(env, "reader", READER_PASS);
    const blocked = await api(env, "/api/admin/sight-words", {
      method: "POST",
      cookie: reader.cookie,
      body: { add: ["please"] }
    });
    assert.equal(blocked.status, 403);

    const admin = await login(env, "admin", ADMIN_PASS);
    const badOrigin = await api(env, "/api/admin/sight-words", {
      method: "POST",
      cookie: admin.cookie,
      origin: SITE,
      body: { add: ["please"] }
    });
    assert.equal(badOrigin.status, 403);

    const anon = await api(env, "/api/admin/sight-words");
    assert.equal(anon.status, 401);
  });

  it("issues a Wandering Panda bearer token and rejects a bad passphrase", async () => {
    const bad = await corsApi(env, "/api/wp/auth", {
      method: "POST",
      body: { passphrase: "nope" }
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.headers.get("Access-Control-Allow-Origin"), SITE);
    assert.deepEqual(await bad.json(), { error: "Invalid passphrase" });

    const ok = await corsApi(env, "/api/wp/auth", {
      method: "POST",
      body: { passphrase: READER_PASS }
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("Cache-Control"), "no-store");
    const body = await ok.json();
    assert.equal(body.ok, true);
    assert.equal(body.role, "reader");
    assert.ok(body.token);
    assert.ok(body.expiresAt);
  });

  it("upserts Wandering Panda words, hides built-in hanzi, and serves the public deck", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const created = await api(env, "/api/admin/wp/words", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        items: [
          { hanzi: "山", pinyin: "shan1", english: "mountain", breakdown: "peak", city: "custom", priority: 3 },
          { hanzi: "水", pinyin: "shui3", english: "water", priority: 1 }
        ]
      }
    });
    assert.equal(created.status, 200);
    assert.deepEqual(await created.json(), { ok: true, count: 2 });

    const hidden = await api(env, `/api/admin/wp/words/${encodeURIComponent("人")}`, {
      method: "DELETE",
      cookie: admin.cookie
    });
    assert.equal(hidden.status, 200);
    assert.deepEqual(await hidden.json(), { ok: true, hanzi: "人", active: 0 });

    const deckRes = await corsApi(env, "/api/wp/deck");
    const deck = await deckRes.json();
    assert.equal(deckRes.headers.get("Cache-Control"), "public, max-age=60");
    assert.deepEqual(deck.words.map((row) => row.hanzi), ["山", "水"]);
    assert.deepEqual(deck.removed, ["人"]);
  });

  it("merges Wandering Panda progress from a bearer token or session cookie", async () => {
    const auth = await corsApi(env, "/api/wp/auth", {
      method: "POST",
      body: { passphrase: ADMIN_PASS }
    });
    const { token } = await auth.json();

    const first = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: {
        items: [{
          hanzi: "山",
          correct_days: ["2026-12-20", "2026-12-21"],
          got_it_count: 2,
          missed_count: 1,
          last_rating: "got_it",
          last_seen_at: "2026-12-21T10:00:00.000Z"
        }]
      }
    });
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    assert.equal(firstBody.ok, true);
    assert.equal(firstBody.merged, 1);
    assert.deepEqual(firstBody.progress["山"].correct_days, ["2026-12-20", "2026-12-21"]);

    const second = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: {
        hanzi: "山",
        correct_days: ["2026-12-21", "2026-12-22"],
        got_it_count: 1,
        got_it_delta: 2,
        last_rating: "shaky",
        last_seen_at: "2026-12-22T10:00:00.000Z"
      }
    });
    const secondBody = await second.json();
    assert.deepEqual(secondBody.progress["山"].correct_days, ["2026-12-20", "2026-12-21", "2026-12-22"]);
    assert.equal(secondBody.progress["山"].got_it_count, 4);
    assert.equal(secondBody.progress["山"].last_rating, "shaky");

    const admin = await login(env, "admin", ADMIN_PASS);
    const cookieRead = await corsApi(env, "/api/wp/progress", { cookie: admin.cookie });
    assert.equal(cookieRead.status, 200);
    const cookieBody = await cookieRead.json();
    assert.equal(cookieBody.progress["山"].got_it_count, 4);

    const anon = await corsApi(env, "/api/wp/progress");
    assert.equal(anon.status, 401);
    assert.equal(anon.headers.get("Access-Control-Allow-Origin"), SITE);
  });

  it("writes Wandering Panda progress with a single D1 batch for 50 or fewer items", async () => {
    const auth = await corsApi(env, "/api/wp/auth", {
      method: "POST",
      body: { passphrase: READER_PASS }
    });
    const { token } = await auth.json();
    const spy = spyProgressWrites(env);
    const items = [];
    for (let i = 0; i < 26; i++) {
      items.push({
        hanzi: "测" + i,
        got_it_count: 1,
        last_seen_at: "2026-12-26T10:00:00.000Z"
      });
    }
    const res = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.merged, 26);
    assert.equal(Object.keys(body.progress).length, 26);
    assert.deepEqual(spy.batchSizes, [26]);
    assert.equal(spy.writeRunsOutsideBatch, 0);
  });

  it("chunks Wandering Panda progress writes into D1 batches of 50", async () => {
    const auth = await corsApi(env, "/api/wp/auth", {
      method: "POST",
      body: { passphrase: ADMIN_PASS }
    });
    const { token } = await auth.json();
    const spy = spyProgressWrites(env);
    const items = [];
    for (let i = 0; i < 51; i++) {
      items.push({
        hanzi: "批" + i,
        missed_count: 1,
        last_rating: "missed"
      });
    }
    const res = await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: { items }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.merged, 51);
    assert.equal(Object.keys(body.progress).length, 51);
    assert.deepEqual(spy.batchSizes, [50, 1]);
    assert.equal(spy.writeRunsOutsideBatch, 0);
  });

  it("summarizes Wandering Panda mastery, weak words, and recent activity", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    await api(env, "/api/admin/wp/words", {
      method: "POST",
      cookie: admin.cookie,
      body: { hanzi: "山", pinyin: "shan1", english: "mountain" }
    });
    const auth = await corsApi(env, "/api/wp/auth", {
      method: "POST",
      body: { passphrase: READER_PASS }
    });
    const { token } = await auth.json();
    await corsApi(env, "/api/wp/progress", {
      method: "POST",
      token,
      body: {
        items: [
          {
            hanzi: "山",
            correct_days: ["2026-12-20", "2026-12-21", "2026-12-22"],
            got_it_count: 3,
            last_seen_at: new Date().toISOString()
          },
          {
            hanzi: "水",
            correct_days: ["2026-12-20"],
            missed_count: 2,
            shaky_count: 1,
            read_taps: 1,
            last_rating: "missed",
            last_seen_at: new Date().toISOString()
          }
        ]
      }
    });

    const summaryRes = await api(env, "/api/admin/wp/summary", { cookie: admin.cookie });
    assert.equal(summaryRes.status, 200);
    const summary = await summaryRes.json();
    assert.equal(summary.totalTracked, 2);
    assert.equal(summary.mastered.length, 1);
    assert.equal(summary.mastered[0].hanzi, "山");
    assert.equal(summary.weakWords[0].hanzi, "水");
    assert.ok(summary.recentActivity.count >= 2);
    assert.ok(summary.strengths.some((row) => row.hanzi === "山"));
  });
});
