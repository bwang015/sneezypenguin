import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import {
  ADMIN_PASS,
  READER_PASS,
  api,
  createEnv,
  login,
  page
} from "./helpers.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function publishSightBook(env, cookie, extra = {}) {
  const created = await api(env, "/api/admin/books", {
    method: "POST",
    cookie,
    body: {
      id: extra.id,
      track_id: extra.track_id || "track-sight-word",
      number: extra.number || 1,
      title: extra.title || "Sight Book",
      status: extra.status || "published",
      sight_targets: extra.sight_targets,
      pages: extra.pages || [
        { page_num: 1, text: "I see the cat.", sight_targets: extra.pageTargets },
        { page_num: 2, text: "We can go." }
      ]
    }
  });
  return created;
}

function matches(el, selector) {
  if (selector.startsWith(".")) return String(el.className || "").split(/\s+/).includes(selector.slice(1));
  return el.tagName === selector.toUpperCase();
}

function walk(node, visit) {
  visit(node);
  (node.childNodes || []).forEach((child) => walk(child, visit));
}

function makeEl(tag) {
  const el = {
    tagName: String(tag).toUpperCase(),
    className: "",
    attributes: {},
    childNodes: [],
    listeners: {},
    style: {},
    disabled: false,
    type: "",
    id: "",
    hidden: false,
    parentNode: null,
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === "class") this.className = String(value);
    },
    getAttribute(name) {
      return this.attributes[name];
    },
    appendChild(child) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    },
    addEventListener(type, fn) {
      this.listeners[type] = this.listeners[type] || [];
      this.listeners[type].push(fn);
    },
    click() {
      (this.listeners.click || []).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {} }));
    },
    querySelectorAll(selector) {
      const found = [];
      walk(this, (node) => {
        if (node !== this && node.tagName && matches(node, selector)) found.push(node);
      });
      return found;
    },
    get textContent() {
      if (!this.childNodes.length) return this._text || "";
      return this.childNodes.map((child) => child.textContent).join("");
    },
    set textContent(value) {
      this._text = String(value);
      this.childNodes = [];
    },
    get innerHTML() {
      return this._html || "";
    },
    set innerHTML(value) {
      this._html = String(value);
      this.childNodes = [];
      this._text = "";
    }
  };
  return el;
}

function createFakeDom() {
  const body = makeEl("body");
  const document = {
    body,
    listeners: {},
    createElement(tag) {
      return makeEl(tag);
    },
    createTextNode(text) {
      return {
        tagName: "#text",
        childNodes: [],
        textContent: String(text)
      };
    },
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    removeEventListener(type) {
      delete this.listeners[type];
    }
  };
  return { document, makeEl, body };
}

function loadBookView() {
  const { document, makeEl, body } = createFakeDom();
  const window = { document };
  const context = { window, document, console };
  vm.createContext(context);
  vm.runInContext(readFileSync(join(root, "public/book-view.js"), "utf8"), context);
  return { SPBookView: window.SPBookView, document, makeEl, body };
}

function sightPayload(stars = []) {
  return {
    book: {
      id: "book-sight",
      title: "Sight Book",
      pdf_drive_url: "https://example.test/sample.pdf"
    },
    track: {
      id: "track-sight-word",
      slug: "sight-word",
      public_label: "Sight-Word Track",
      mode: "sight_word"
    },
    pages: [
      { page_num: 1, text: "I see the cat.", image_url: null },
      { page_num: 2, text: "We can go.", image_url: "https://example.test/go.png" }
    ],
    tokens: [
      { page_num: 1, word_index: 0, token: "I", kind: "word", is_sight_target: 1 },
      { page_num: 1, word_index: 1, token: "see", kind: "word", is_sight_target: 1 },
      { page_num: 1, word_index: 2, token: "the", kind: "word", is_sight_target: 1 },
      { page_num: 1, word_index: 3, token: "cat", kind: "word", is_sight_target: 0 },
      { page_num: 1, word_index: 4, token: ".", kind: "punct", is_sight_target: 0 },
      { page_num: 2, word_index: 0, token: "We", kind: "word", is_sight_target: 1 },
      { page_num: 2, word_index: 1, token: "can", kind: "word", is_sight_target: 1 },
      { page_num: 2, word_index: 2, token: "go", kind: "word", is_sight_target: 1 },
      { page_num: 2, word_index: 3, token: ".", kind: "punct", is_sight_target: 0 }
    ],
    stars
  };
}

describe("phase 3 sight-word track", () => {
  let env;
  let sqlite;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
    sqlite = created.sqlite;
  });

  it("applies migration 0005 and seeds the public Sight-Word Track", () => {
    const sql = readFileSync(join(root, "migrations/0005_sight_word_track.sql"), "utf8");
    assert.match(sql, /track-sight-word/);
    assert.match(sql, /Sight-Word Track/);
    assert.match(sql, /sight_word_stars/);
    assert.match(sql, /ON DELETE CASCADE/);
    const track = sqlite.prepare("SELECT * FROM tracks WHERE id = ?").get("track-sight-word");
    assert.equal(track.slug, "sight-word");
    assert.equal(track.public_label, "Sight-Word Track");
    assert.equal(track.mode, "sight_word");
    assert.equal(track.difficulty_level, 1);
    assert.equal(track.active_patterns, '["pre-primer"]');
    assert.equal(track.generation_paused, 0);
    const columns = sqlite.prepare("PRAGMA table_info(sight_word_stars)").all().map((row) => row.name);
    assert.deepEqual(columns, ["book_id", "page_num", "word_index", "popped_at"]);
  });

  it("marks book-level and per-page sight targets case-insensitively", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const created = await publishSightBook(env, admin.cookie, {
      sight_targets: ["I", "THE"],
      pageTargets: ["See"]
    });
    assert.equal(created.status, 200);
    const book = await created.json();
    assert.equal(book.track.mode, "sight_word");
    assert.equal(book.track.public_label, "Sight-Word Track");
    const page1 = book.tokens.filter((token) => token.page_num === 1 && token.kind === "word");
    assert.equal(page1.find((token) => token.token === "I").is_sight_target, 1);
    assert.equal(page1.find((token) => token.token === "see").is_sight_target, 1);
    assert.equal(page1.find((token) => token.token === "the").is_sight_target, 1);
    assert.equal(page1.find((token) => token.token === "cat").is_sight_target, 0);
    const page2 = book.tokens.filter((token) => token.page_num === 2 && token.kind === "word");
    assert.equal(page2.find((token) => token.token === "We").is_sight_target, 0);
    assert.deepEqual(book.stars, []);

    const bad = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-sight-word",
        number: 9,
        title: "Bad targets",
        status: "draft",
        sight_targets: "I, see",
        pages: [{ page_num: 1, text: "I see." }]
      }
    });
    assert.equal(bad.status, 400);
  });

  it("upserts a book that already has stars without foreign-key errors", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const created = await publishSightBook(env, admin.cookie, {
      id: "book-upsert-1",
      sight_targets: ["I", "see", "the"]
    });
    assert.equal(created.status, 200);
    const book = await created.json();
    const target = book.tokens.find((token) => token.token === "I");
    const boomed = await api(env, `/api/books/${book.book.id}/boom`, {
      method: "POST",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: target.word_index }
    });
    assert.equal(boomed.status, 200);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sight_word_stars WHERE book_id = ?").get(book.book.id).n, 1);

    const upserted = await publishSightBook(env, admin.cookie, {
      id: "book-upsert-1",
      title: "Sight Book Updated",
      sight_targets: ["we", "can"],
      pages: [
        { page_num: 1, text: "We can go." }
      ]
    });
    assert.equal(upserted.status, 200);
    const next = await upserted.json();
    assert.equal(next.book.id, "book-upsert-1");
    assert.equal(next.book.title, "Sight Book Updated");
    assert.equal(next.tokens.find((token) => token.token === "We").is_sight_target, 1);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sight_word_stars WHERE book_id = ?").get("book-upsert-1").n, 0);
  });

  it("persists boom stars idempotently and reports page and book completion", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const created = await publishSightBook(env, admin.cookie, {
      sight_targets: ["I", "see", "the", "we", "can", "go"]
    });
    const book = await created.json();
    const first = book.tokens.find((token) => token.page_num === 1 && token.token === "I");

    const opened = await api(env, `/api/books/${book.book.id}`, { cookie: reader.cookie });
    const openedBody = await opened.json();
    assert.equal(opened.status, 200);
    assert.equal(openedBody.track.slug, "sight-word");
    assert.equal(openedBody.tokens.every((token) => token.is_sight_target === 0 || token.is_sight_target === 1), true);
    assert.deepEqual(openedBody.stars, []);

    const boom = await api(env, `/api/books/${book.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: first.word_index }
    });
    const boomBody = await boom.json();
    assert.equal(boom.status, 200);
    assert.equal(boomBody.ok, true);
    assert.equal(boomBody.star.page_num, 1);
    assert.equal(boomBody.star.word_index, first.word_index);
    assert.ok(boomBody.star.popped_at);
    assert.equal(boomBody.earned_count, 1);
    assert.equal(boomBody.total_targets, 6);
    assert.equal(boomBody.page_complete, false);
    assert.equal(boomBody.book_complete, false);

    const again = await api(env, `/api/books/${book.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: first.word_index }
    });
    const againBody = await again.json();
    assert.equal(again.status, 200);
    assert.equal(againBody.earned_count, 1);
    assert.equal(againBody.star.popped_at, boomBody.star.popped_at);

    const pageTargets = book.tokens.filter((token) => token.page_num === 1 && token.is_sight_target === 1);
    for (const token of pageTargets) {
      await api(env, `/api/books/${book.book.id}/boom`, {
        method: "POST",
        cookie: reader.cookie,
        body: { page_num: 1, word_index: token.word_index }
      });
    }
    const afterPage = await api(env, `/api/books/${book.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: first.word_index }
    });
    assert.equal((await afterPage.json()).page_complete, true);

    const rest = book.tokens.filter((token) => token.page_num === 2 && token.is_sight_target === 1);
    let last;
    for (const token of rest) {
      last = await api(env, `/api/books/${book.book.id}/boom`, {
        method: "POST",
        cookie: admin.cookie,
        body: { page_num: 2, word_index: token.word_index }
      });
    }
    const done = await last.json();
    assert.equal(done.book_complete, true);
    assert.equal(done.earned_count, 6);
  });

  it("rejects boom without auth, with a bad Origin, on drafts for readers, and on invalid targets", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const published = await (await publishSightBook(env, admin.cookie, {
      number: 2,
      sight_targets: ["I"]
    })).json();
    const draft = await (await publishSightBook(env, admin.cookie, {
      number: 3,
      status: "draft",
      sight_targets: ["I"]
    })).json();
    const target = published.tokens.find((token) => token.token === "I");
    const cat = published.tokens.find((token) => token.token === "cat");

    const anon = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      body: { page_num: 1, word_index: target.word_index }
    });
    assert.equal(anon.status, 401);

    const missingOrigin = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      origin: null,
      body: { page_num: 1, word_index: target.word_index }
    });
    assert.equal(missingOrigin.status, 403);

    const badOrigin = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      origin: "https://evil.example",
      body: { page_num: 1, word_index: target.word_index }
    });
    assert.equal(badOrigin.status, 403);

    const draftBoom = await api(env, `/api/books/${draft.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: 0 }
    });
    assert.equal(draftBoom.status, 404);

    const missing = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: 99 }
    });
    assert.equal(missing.status, 404);

    const notTarget = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    assert.equal(notTarget.status, 400);

    const badBody = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: "1", word_index: target.word_index }
    });
    assert.equal(badBody.status, 400);

    const nullBody = await api(env, `/api/books/${published.book.id}/boom`, {
      method: "POST",
      cookie: reader.cookie,
      body: null
    });
    assert.equal(nullBody.status, 400);
  });

  it("filters books and admin track tools by phonics and sight-word tracks", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 1,
        title: "Phonics Book",
        status: "published",
        pages: [{ page_num: 1, text: "The cat sat." }]
      }
    });
    await publishSightBook(env, admin.cookie, { number: 1, title: "Sight Book" });

    const tracks = await (await api(env, "/api/tracks", { cookie: reader.cookie })).json();
    assert.equal(tracks.tracks.length, 2);
    assert.equal(tracks.tracks.some((track) => track.public_label === "Sight-Word Track"), true);

    const phonicsBooks = await (await api(env, "/api/tracks/phonics/books", { cookie: reader.cookie })).json();
    const sightBooks = await (await api(env, "/api/tracks/sight-word/books", { cookie: reader.cookie })).json();
    assert.equal(phonicsBooks.books.length, 1);
    assert.equal(phonicsBooks.books[0].title, "Phonics Book");
    assert.equal(sightBooks.books.length, 1);
    assert.equal(sightBooks.books[0].title, "Sight Book");

    for (const trackId of ["track-phonics", "track-sight-word"]) {
      const track = await api(env, `/api/admin/tracks/${trackId}`, { cookie: admin.cookie });
      assert.equal(track.status, 200);
      const gate = await api(env, `/api/admin/tracks/${trackId}/gate`, { cookie: admin.cookie });
      assert.equal(gate.status, 200);
      const words = await api(env, `/api/admin/tracks/${trackId}/words`, { cookie: admin.cookie });
      assert.equal(words.status, 200);
    }

    const added = await api(env, "/api/admin/tracks/track-sight-word/words", {
      method: "POST",
      cookie: admin.cookie,
      body: { word: "the", pattern: "pre-primer" }
    });
    assert.equal(added.status, 201);

    const sightAdminBooks = await (await api(env, "/api/tracks/sight-word/books", { cookie: admin.cookie })).json();
    const session = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: sightAdminBooks.books[0].id }
    });
    assert.equal(session.status, 201);
    const sessionId = (await session.json()).session.id;
    const flagged = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: admin.cookie,
      body: { page_num: 1, word_index: 0 }
    });
    assert.equal(flagged.status, 200);
    const mood = await api(env, `/api/admin/sessions/${sessionId}/mood-taps`, {
      method: "POST",
      cookie: admin.cookie,
      body: { mood: "happy" }
    });
    assert.equal(mood.status, 201);
    const memo = await api(env, `/api/admin/sessions/${sessionId}/voice-memos`, {
      method: "POST",
      cookie: admin.cookie,
      body: { transcript: "I see the cat." }
    });
    assert.equal(memo.status, 201);
    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: { notes: "ok" }
    });
    assert.equal(submitted.status, 200);
  });

  it("renders Word Boom pills, star counter, sound toggle, and Star Unlock without reset or PDF", () => {
    const { SPBookView, makeEl } = loadBookView();
    const root = makeEl("div");
    root.className = "book-view";
    const booms = [];
    const payload = sightPayload();

    SPBookView.renderPage({
      root,
      payload,
      pageIndex: 0,
      mode: "reader",
      flags: [],
      onBoom(token) {
        booms.push(token.token);
      }
    });

    assert.match(root.textContent, /★ 0 \/ 6/);
    assert.match(root.textContent, /Sound On/);
    const pills = root.querySelectorAll("button").filter((btn) => String(btn.className).includes("token-boom"));
    assert.equal(pills.length, 3);
    const first = pills[0];
    assert.equal(first.getAttribute("aria-pressed"), "false");
    assert.match(first.textContent, /☆/);
    assert.match(first.className, /token-boom/);
    first.click();
    assert.deepEqual(booms, ["I"]);

    const sound = root.querySelectorAll("button").find((btn) => String(btn.className).includes("sound-toggle"));
    assert.equal(sound.getAttribute("aria-pressed"), "true");
    sound.click();
    const soundOff = root.querySelectorAll("button").find((btn) => String(btn.className).includes("sound-toggle"));
    assert.equal(soundOff.getAttribute("aria-pressed"), "false");
    assert.match(root.textContent, /Sound Off/);

    const popped = sightPayload([
      { page_num: 1, word_index: 0, popped_at: "2026-12-20T00:00:00.000Z" },
      { page_num: 1, word_index: 1, popped_at: "2026-12-20T00:00:00.000Z" },
      { page_num: 1, word_index: 2, popped_at: "2026-12-20T00:00:00.000Z" },
      { page_num: 2, word_index: 0, popped_at: "2026-12-20T00:00:00.000Z" },
      { page_num: 2, word_index: 1, popped_at: "2026-12-20T00:00:00.000Z" },
      { page_num: 2, word_index: 2, popped_at: "2026-12-20T00:00:00.000Z" }
    ]);
    SPBookView.renderPage({
      root,
      payload: popped,
      pageIndex: 0,
      mode: "reader",
      onBoom() {}
    });
    const poppedPill = root.querySelectorAll("button").find((btn) => String(btn.className).includes("token-boom-popped"));
    assert.ok(poppedPill);
    assert.equal(poppedPill.getAttribute("aria-pressed"), "true");
    assert.match(poppedPill.textContent, /★/);
    assert.match(root.textContent, /★ 6 \/ 6/);
    assert.match(root.textContent, /Star Unlock/);

    const toggle = root.querySelectorAll("button").find((btn) => String(btn.className).includes("fullscreen-toggle"));
    toggle.click();
    assert.equal(SPBookView.isFullscreen(), true);
    assert.match(root.textContent, /Star Unlock/);
    assert.match(root.textContent, /★ 6 \/ 6/);
    assert.ok(root.querySelectorAll("button").find((btn) => String(btn.className).includes("sound-toggle")));

    assert.doesNotMatch(root.textContent, /Open PDF/);
    assert.doesNotMatch(root.textContent, /Reset/);
    const resetButtons = root.querySelectorAll("button").filter((btn) => /reset/i.test(btn.textContent));
    assert.equal(resetButtons.length, 0);
    SPBookView.unmount();
    SPBookView.setSoundOn(true);
  });

  it("keeps admin reading-mode flag taps on the sight-word track", () => {
    const { SPBookView, makeEl } = loadBookView();
    const root = makeEl("div");
    const toggles = [];
    SPBookView.renderPage({
      root,
      payload: sightPayload(),
      pageIndex: 0,
      mode: "admin",
      flags: [],
      onToggleFlag(token, isFlagged) {
        toggles.push({ token: token.token, isFlagged });
      }
    });
    const words = root.querySelectorAll("button").filter((btn) => String(btn.className).includes("token-word"));
    assert.ok(words.length >= 4);
    assert.equal(root.querySelectorAll("button").filter((btn) => String(btn.className).includes("token-boom")).length, 0);
    words[0].click();
    assert.equal(toggles[0].token, "I");
  });

  it("hides Sight-Word Track tabs and track-switcher controls on reader and admin pages", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const readerHtml = await (await page(env, "/reader", reader.cookie)).text();
    const adminHtml = await (await page(env, "/admin", admin.cookie)).text();
    const readerJs = await (await page(env, "/reader.js", reader.cookie)).text();
    const adminJs = await (await page(env, "/admin.js", admin.cookie)).text();
    for (const html of [readerHtml, adminHtml]) {
      assert.doesNotMatch(html, /Sight-Word Track/);
      assert.doesNotMatch(html, /track-sight-word/);
      assert.doesNotMatch(html, /track-switcher/);
      assert.doesNotMatch(html, /track-tab/);
      assert.doesNotMatch(html, /Choose a track/);
      assert.doesNotMatch(html, /role="tablist"/);
      assert.match(html, /129a6f3ca7f748bf9589964afd510221/);
      assert.doesNotMatch(html, /Reset progress/);
      assert.match(html, /<\/body>/);
      const beaconAt = html.lastIndexOf("129a6f3ca7f748bf9589964afd510221");
      const bodyAt = html.lastIndexOf("</body>");
      assert.ok(beaconAt > 0 && beaconAt < bodyAt);
    }
    assert.match(readerHtml, /Published books on this shelf/);
    assert.match(adminHtml, /Word bank/);
    assert.match(adminHtml, /Previewing as Reader/);
    assert.doesNotMatch(adminHtml, /Track settings/);
    for (const js of [readerJs, adminJs]) {
      assert.doesNotMatch(js, /track-switcher/);
      assert.doesNotMatch(js, /track-sight-word/);
      assert.doesNotMatch(js, /Sight-Word Track/);
      assert.match(js, /\/api\/tracks\/phonics\/books/);
      assert.match(js, /track-phonics/);
    }
  });

  it("keeps the Phonics Track shelf, flags, and published books working after the switcher is hidden", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const created = await api(env, "/api/admin/books", {
      method: "POST",
      cookie: admin.cookie,
      body: {
        track_id: "track-phonics",
        number: 4,
        title: "Phonics Shelf Book",
        status: "published",
        pages: [
          { page_num: 1, text: "The cat sat." },
          { page_num: 2, text: "A dog ran!" }
        ]
      }
    });
    assert.equal(created.status, 200);
    const book = await created.json();
    assert.equal(book.track.id, "track-phonics");
    assert.equal(book.track.mode, "phonics");

    const shelf = await (await api(env, "/api/tracks/phonics/books", { cookie: reader.cookie })).json();
    assert.equal(shelf.books.some((row) => row.title === "Phonics Shelf Book"), true);

    const opened = await api(env, `/api/books/${book.book.id}`, { cookie: reader.cookie });
    const openedBody = await opened.json();
    assert.equal(opened.status, 200);
    assert.equal(openedBody.track.slug, "phonics");
    assert.ok(openedBody.tokens.some((token) => token.token === "cat"));

    const flagged = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: 1, undo: false }
    });
    assert.equal(flagged.status, 200);
    const flaggedBody = await flagged.json();
    assert.equal(flaggedBody.flags.some((flag) => flag.word === "cat" && flag.state === "needs_work"), true);

    const session = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    assert.equal(session.status === 200 || session.status === 201, true);
    const sessionId = (await session.json()).session.id;
    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: { notes: "ok" }
    });
    assert.equal(submitted.status, 200);
  });
});
