import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_PASS,
  READER_PASS,
  createAssets,
  createEnv,
  login,
  page
} from "./helpers.js";

function assetsWithoutContentType(contentType) {
  const inner = createAssets();
  return {
    async fetch(request) {
      const asset = await inner.fetch(request);
      const headers = contentType == null ? undefined : { "Content-Type": contentType };
      return new Response(asset.body, { status: asset.status, headers });
    }
  };
}

function assertAssetHeaders(res, contentType) {
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Content-Type"), contentType);
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
}

describe("static asset Content-Type", () => {
  let env;

  beforeEach(async () => {
    const created = await createEnv({ ASSETS: assetsWithoutContentType() });
    env = created.env;
  });

  it("sets Content-Type on public CSS and JS when ASSETS omits it", async () => {
    const css = await page(env, "/styles.css");
    assertAssetHeaders(css, "text/css; charset=utf-8");
    assert.match(await css.text(), /font-family/);

    const loginJs = await page(env, "/login.js");
    assertAssetHeaders(loginJs, "text/javascript; charset=utf-8");
    assert.match(await loginJs.text(), /passphrase/);
  });

  it("sets Content-Type when ASSETS returns an empty Content-Type", async () => {
    const created = await createEnv({ ASSETS: assetsWithoutContentType("") });
    const css = await page(created.env, "/styles.css");
    assertAssetHeaders(css, "text/css; charset=utf-8");
    const loginJs = await page(created.env, "/login.js");
    assertAssetHeaders(loginJs, "text/javascript; charset=utf-8");
  });

  it("sets Content-Type on auth-gated scripts when ASSETS omits it", async () => {
    const reader = await login(env, "reader", READER_PASS);
    const readerJs = await page(env, "/reader.js", reader.cookie);
    assertAssetHeaders(readerJs, "text/javascript; charset=utf-8");
    const bookView = await page(env, "/book-view.js", reader.cookie);
    assertAssetHeaders(bookView, "text/javascript; charset=utf-8");

    const admin = await login(env, "admin", ADMIN_PASS);
    const adminJs = await page(env, "/admin.js", admin.cookie);
    assertAssetHeaders(adminJs, "text/javascript; charset=utf-8");
    const adminReaderJs = await page(env, "/reader.js", admin.cookie);
    assertAssetHeaders(adminReaderJs, "text/javascript; charset=utf-8");
    const adminBookView = await page(env, "/book-view.js", admin.cookie);
    assertAssetHeaders(adminBookView, "text/javascript; charset=utf-8");
  });

  it("keeps an existing Content-Type from ASSETS", async () => {
    const created = await createEnv();
    const css = await page(created.env, "/styles.css");
    assert.equal(css.status, 200);
    assert.equal(css.headers.get("Content-Type"), "text/css");
    assert.equal(css.headers.get("X-Content-Type-Options"), "nosniff");
  });

  it("does not relabel a missing asset as CSS or JavaScript", async () => {
    const missing = await page(env, "/missing.css");
    assert.equal(missing.status, 404);
    assert.notEqual(missing.headers.get("Content-Type"), "text/css; charset=utf-8");
    assert.equal(missing.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(missing.headers.get("Cache-Control"), "no-store");
  });
});
