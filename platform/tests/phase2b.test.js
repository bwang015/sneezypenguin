import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_PASS,
  READER_PASS,
  api,
  createEnv,
  login,
  uploadImage
} from "./helpers.js";
import { MAX_IMAGE_BYTES } from "../src/media.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const WEBP_BYTES = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20
]);

async function createBook(env, cookie, { number = 1, status = "published", pages } = {}) {
  const created = await api(env, "/api/admin/books", {
    method: "POST",
    cookie,
    body: {
      track_id: "track-phonics",
      number,
      title: "Picture Book " + number,
      status,
      pages: pages || [
        { page_num: 1, text: "The cat sat." },
        { page_num: 2, text: "The sun is hot." }
      ]
    }
  });
  assert.equal(created.status, 200);
  return created.json();
}

describe("phase 2b page media", () => {
  let env;
  let sqlite;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
    sqlite = created.sqlite;
  });

  it("applies the 0004 page media migration", () => {
    const columns = sqlite.prepare("PRAGMA table_info(book_pages)").all().map((row) => row.name);
    assert.ok(columns.includes("image_key"));
    assert.ok(columns.includes("image_content_type"));
    assert.ok(columns.includes("image_updated_at"));
    const sql = readFileSync(join(root, "migrations/0004_page_media.sql"), "utf8");
    assert.match(sql, /image_key/);
    assert.match(sql, /image_content_type/);
    assert.match(sql, /image_updated_at/);
    const wrangler = readFileSync(join(root, "wrangler.jsonc"), "utf8");
    assert.match(wrangler, /"binding": "MEDIA"/);
    assert.match(wrangler, /sneezypenguin-media/);
  });

  it("uploads WebP, PNG, and JPEG illustrations for admin", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await createBook(env, admin.cookie, { number: 1 });
    const bookId = book.book.id;

    const png = await uploadImage(env, `/api/admin/books/${bookId}/pages/1/image`, {
      cookie: admin.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    assert.equal(png.status, 200);
    const pngBody = await png.json();
    assert.equal(pngBody.page.has_image, true);
    assert.match(pngBody.page.image_url, new RegExp(`^/api/books/${bookId}/pages/1/image\\?v=`));
    assert.equal(pngBody.page.image_key, `books/${bookId}/pages/1.png`);

    const jpeg = await uploadImage(env, `/api/admin/books/${bookId}/pages/1/image`, {
      cookie: admin.cookie,
      bytes: JPEG_BYTES,
      contentType: "image/jpeg"
    });
    assert.equal(jpeg.status, 200);
    const jpegBody = await jpeg.json();
    assert.equal(jpegBody.page.image_key, `books/${bookId}/pages/1.jpg`);
    assert.equal(env.MEDIA.store.has(`books/${bookId}/pages/1.png`), false);
    assert.equal(env.MEDIA.store.has(`books/${bookId}/pages/1.jpg`), true);

    const webp = await uploadImage(env, `/api/admin/books/${bookId}/pages/2/image`, {
      cookie: admin.cookie,
      bytes: WEBP_BYTES,
      contentType: "image/webp"
    });
    assert.equal(webp.status, 200);
    assert.equal((await webp.json()).page.image_content_type, "image/webp");

    const audit = sqlite.prepare("SELECT action FROM admin_audit WHERE action = 'put_page_image'").all();
    assert.ok(audit.length >= 3);

    const detail = await api(env, `/api/books/${bookId}`, { cookie: admin.cookie });
    const payload = await detail.json();
    assert.equal(payload.pages[0].has_image, true);
    assert.match(payload.pages[0].image_url, /^\/api\/books\/.+\/pages\/1\/image\?v=/);
    assert.equal(payload.pages[1].has_image, true);
  });

  it("rejects bad image uploads and unauthorized writers", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const book = await createBook(env, admin.cookie, { number: 2 });
    const path = `/api/admin/books/${book.book.id}/pages/1/image`;

    const badMime = await uploadImage(env, path, {
      cookie: admin.cookie,
      bytes: PNG_BYTES,
      contentType: "image/gif"
    });
    assert.equal(badMime.status, 415);

    const mismatch = await uploadImage(env, path, {
      cookie: admin.cookie,
      bytes: JPEG_BYTES,
      contentType: "image/png"
    });
    assert.equal(mismatch.status, 415);

    const huge = new Uint8Array(MAX_IMAGE_BYTES + 1);
    huge.set(JPEG_BYTES, 0);
    const oversized = await uploadImage(env, path, {
      cookie: admin.cookie,
      bytes: huge,
      contentType: "image/jpeg"
    });
    assert.equal(oversized.status, 413);

    const missing = await uploadImage(env, `/api/admin/books/${book.book.id}/pages/9/image`, {
      cookie: admin.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    assert.equal(missing.status, 404);

    const readerPut = await uploadImage(env, path, {
      cookie: reader.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    assert.equal(readerPut.status, 403);

    const anon = await uploadImage(env, path, {
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    assert.equal(anon.status, 401);

    const csrf = await uploadImage(env, path, {
      cookie: admin.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png",
      origin: "https://evil.example"
    });
    assert.equal(csrf.status, 403);
  });

  it("returns 503 when MEDIA is not bound", async () => {
    const created = await createEnv({ MEDIA: null });
    const admin = await login(created.env, "admin", ADMIN_PASS);
    const book = await createBook(created.env, admin.cookie, { number: 3 });
    const put = await uploadImage(created.env, `/api/admin/books/${book.book.id}/pages/1/image`, {
      cookie: admin.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    assert.equal(put.status, 503);
    assert.equal((await put.json()).error, "Media storage is not configured");
  });

  it("auth-gates illustration reads and keeps them private", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const published = await createBook(env, admin.cookie, { number: 4, status: "published" });
    const draft = await createBook(env, admin.cookie, { number: 5, status: "draft" });

    await uploadImage(env, `/api/admin/books/${published.book.id}/pages/1/image`, {
      cookie: admin.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    await uploadImage(env, `/api/admin/books/${draft.book.id}/pages/1/image`, {
      cookie: admin.cookie,
      bytes: JPEG_BYTES,
      contentType: "image/jpeg"
    });

    const imagePath = `/api/books/${published.book.id}/pages/1/image`;
    const anon = await api(env, imagePath);
    assert.equal(anon.status, 401);

    const draftRead = await api(env, `/api/books/${draft.book.id}/pages/1/image`, { cookie: reader.cookie });
    assert.ok(draftRead.status === 403 || draftRead.status === 404);

    const readerOk = await api(env, imagePath, { cookie: reader.cookie });
    assert.equal(readerOk.status, 200);
    assert.equal(readerOk.headers.get("Content-Type"), "image/png");
    assert.equal(readerOk.headers.get("Cache-Control"), "private, max-age=300");
    assert.equal(readerOk.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(readerOk.headers.get("X-Robots-Tag"), "noindex, nofollow");
    const etag = readerOk.headers.get("ETag");
    assert.ok(etag);
    const body = new Uint8Array(await readerOk.arrayBuffer());
    assert.equal(body[0], 0x89);

    const notModified = await api(env, imagePath, {
      cookie: reader.cookie,
      headers: { "If-None-Match": etag }
    });
    assert.equal(notModified.status, 304);

    const adminDraft = await api(env, `/api/books/${draft.book.id}/pages/1/image`, { cookie: admin.cookie });
    assert.equal(adminDraft.status, 200);
    assert.equal(adminDraft.headers.get("Content-Type"), "image/jpeg");

    const readerBook = await api(env, `/api/books/${published.book.id}`, { cookie: reader.cookie });
    const readerPayload = await readerBook.json();
    assert.equal(readerPayload.pages[0].has_image, true);
    assert.match(readerPayload.pages[0].image_url, /^\/api\/books\/.+\/pages\/1\/image\?v=/);
    assert.equal(readerPayload.pages[0].image_key, undefined);
    assert.equal(readerPayload.pages[1].has_image, false);
    assert.equal(readerPayload.pages[1].image_url, null);
  });

  it("deletes an illustration and rejects unsafe external URLs", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await createBook(env, admin.cookie, { number: 6 });
    await uploadImage(env, `/api/admin/books/${book.book.id}/pages/1/image`, {
      cookie: admin.cookie,
      bytes: WEBP_BYTES,
      contentType: "image/webp"
    });
    const removed = await api(env, `/api/admin/books/${book.book.id}/pages/1/image`, {
      method: "DELETE",
      cookie: admin.cookie
    });
    assert.equal(removed.status, 200);
    assert.equal((await removed.json()).page.has_image, false);
    const gone = await api(env, `/api/books/${book.book.id}/pages/1/image`, { cookie: admin.cookie });
    assert.equal(gone.status, 404);

    for (const bad of ["javascript:alert(1)", "http://example.test/cat.png", "data:image/png;base64,aaaa"]) {
      const pdf = await api(env, "/api/admin/books", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          track_id: "track-phonics",
          number: 20,
          title: "Bad PDF",
          status: "draft",
          pdf_drive_url: bad,
          pages: [{ page_num: 1, text: "Hi." }]
        }
      });
      assert.equal(pdf.status, 400);

      const image = await api(env, "/api/admin/books", {
        method: "POST",
        cookie: admin.cookie,
        body: {
          track_id: "track-phonics",
          number: 21,
          title: "Bad image",
          status: "draft",
          pages: [{ page_num: 1, text: "Hi.", image_url: bad }]
        }
      });
      assert.equal(image.status, 400);
    }

    const ok = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 7,
        title: "Safe links",
        status: "published",
        pdf_drive_url: "https://example.test/sample.pdf",
        pages: [{ page_num: 1, text: "Hi.", image_url: "https://example.test/cat.png" }]
      }
    });
    assert.equal(ok.status, 200);
    const payload = await ok.json();
    assert.equal(payload.pages[0].has_image, true);
    assert.equal(payload.pages[0].image_url, "https://example.test/cat.png");
  });
});
