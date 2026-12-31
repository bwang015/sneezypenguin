import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassphrase } from "../src/crypto.js";
import { handleRequest } from "../src/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const ORIGIN = "https://read.sneezypenguin.com";
export const READER_PASS = "reader-test-pass";
export const ADMIN_PASS = "admin-test-pass";
export const SESSION_SECRET = "test-session-secret-value-32bytes!";
export const WEBHOOK_SECRET = "test-webhook-secret-value";
export const WEBHOOK_URL = "https://example.test/book-gen";

export function applyMigrations(sqlite) {
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(readFileSync(join(root, "migrations/0001_initial.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0002_seed_tracks.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0003_phase2_feedback.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0004_page_media.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0005_sight_word_track.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0006_expand_gap_types.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0007_capy_and_wandering_panda.sql"), "utf8"));
  sqlite.exec(readFileSync(join(root, "migrations/0008_capy_progress.sql"), "utf8"));
}

export function createD1(sqlite) {
  function statement(sql, params = []) {
    return {
      bind(...next) {
        return statement(sql, next);
      },
      async first() {
        const row = sqlite.prepare(sql).get(...params);
        return row === undefined ? null : row;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...params), success: true };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...params);
        return { success: true, meta: { changes: Number(info.changes || 0) } };
      }
    };
  }
  return {
    prepare(sql) {
      return statement(sql);
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    }
  };
}

export function createMedia() {
  const store = new Map();
  return {
    store,
    async put(key, value, options = {}) {
      const bytes = value instanceof Uint8Array
        ? value
        : value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : new Uint8Array(await new Response(value).arrayBuffer());
      store.set(key, {
        bytes,
        httpMetadata: options.httpMetadata || {},
        httpEtag: `"${key}-${bytes.byteLength}"`
      });
    },
    async get(key) {
      const item = store.get(key);
      if (!item) return null;
      return {
        body: item.bytes,
        httpEtag: item.httpEtag,
        httpMetadata: item.httpMetadata
      };
    },
    async delete(key) {
      store.delete(key);
    }
  };
}

export function createAssets() {
  const files = {
    "/login.html": readFileSync(join(root, "public/login.html"), "utf8"),
    "/reader.html": readFileSync(join(root, "public/reader.html"), "utf8"),
    "/admin.html": readFileSync(join(root, "public/admin.html"), "utf8"),
    "/404.html": readFileSync(join(root, "public/404.html"), "utf8"),
    "/styles.css": readFileSync(join(root, "public/styles.css"), "utf8"),
    "/login.js": readFileSync(join(root, "public/login.js"), "utf8"),
    "/reader.js": readFileSync(join(root, "public/reader.js"), "utf8"),
    "/admin.js": readFileSync(join(root, "public/admin.js"), "utf8"),
    "/book-view.js": readFileSync(join(root, "public/book-view.js"), "utf8")
  };
  return {
    async fetch(request) {
      const url = new URL(request.url);
      const body = files[url.pathname];
      if (body == null) return new Response("Not found", { status: 404 });
      const type = url.pathname.endsWith(".css")
        ? "text/css"
        : url.pathname.endsWith(".js")
          ? "text/javascript"
          : "text/html; charset=utf-8";
      return new Response(body, { status: 200, headers: { "Content-Type": type } });
    }
  };
}

export async function createEnv(extra = {}) {
  const sqlite = new DatabaseSync(":memory:");
  applyMigrations(sqlite);
  const env = {
    DB: createD1(sqlite),
    ASSETS: createAssets(),
    MEDIA: createMedia(),
    SESSION_SECRET,
    SESSION_VERSION: "1",
    ALLOWED_ORIGIN: ORIGIN,
    READER_PASSPHRASE_HASH: await hashPassphrase(READER_PASS, 1000),
    ADMIN_PASSPHRASE_HASH: await hashPassphrase(ADMIN_PASS, 1000),
    ...extra
  };
  return { env, sqlite };
}

export function cookieFrom(response) {
  const raw = response.headers.get("Set-Cookie") || "";
  const match = raw.match(/__Host-sp_session=([^;]*)/);
  return match ? match[1] : "";
}

export function createCtx() {
  const pending = [];
  return {
    pending,
    waitUntil(promise) {
      pending.push(Promise.resolve(promise));
    },
    async flush() {
      await Promise.all(pending);
    }
  };
}

export async function api(env, path, { method = "GET", body, cookie, origin = ORIGIN, ip = "203.0.113.10", headers: extraHeaders = {}, ctx } = {}) {
  const headers = {
    "CF-Connecting-IP": ip,
    ...extraHeaders
  };
  if (cookie) headers.Cookie = `__Host-sp_session=${cookie}`;
  if (method !== "GET" && method !== "HEAD") {
    if (origin) headers.Origin = origin;
    headers["Content-Type"] = "application/json";
  }
  const request = new Request(`https://read.sneezypenguin.com${path}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined
  });
  return handleRequest(request, env, ctx);
}

export async function login(env, role, passphrase) {
  const res = await api(env, "/api/auth/login", {
    method: "POST",
    body: { role, passphrase }
  });
  const data = await res.json();
  return { res, data, cookie: cookieFrom(res) };
}

export async function page(env, path, cookie) {
  const headers = {};
  if (cookie) headers.Cookie = `__Host-sp_session=${cookie}`;
  return handleRequest(new Request(`https://read.sneezypenguin.com${path}`, { headers }), env);
}

export async function uploadImage(env, path, { cookie, bytes, contentType, origin = ORIGIN, method = "PUT", extraHeaders = {} } = {}) {
  const headers = {
    "CF-Connecting-IP": "203.0.113.10",
    Origin: origin,
    "Content-Type": contentType,
    ...extraHeaders
  };
  if (cookie) headers.Cookie = `__Host-sp_session=${cookie}`;
  return handleRequest(new Request(`https://read.sneezypenguin.com${path}`, {
    method,
    headers,
    body: bytes
  }), env);
}
