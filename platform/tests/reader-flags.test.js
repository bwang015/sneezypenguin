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
  uploadImage
} from "./helpers.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);

async function publishBook(env, cookie, { number = 1, status = "published", title = "Sample Book" } = {}) {
  const created = await api(env, "/api/admin/books", {
    method: "POST",
    cookie,
    body: {
      track_id: "track-phonics",
      number,
      title,
      status,
      pdf_drive_url: "https://example.test/sample.pdf",
      pages: [{ page_num: 1, text: "The cat sat. A dog ran!" }]
    }
  });
  assert.equal(created.status, 200);
  return created.json();
}

function createFakeDom() {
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
      accept: "",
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
        (this.listeners.click || []).forEach((fn) => fn({ preventDefault() {} }));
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

  const document = {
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

  return { document, makeEl };
}

function loadBookView() {
  const { document, makeEl } = createFakeDom();
  const window = { document };
  const context = { window, document, console };
  vm.createContext(context);
  vm.runInContext(readFileSync(join(root, "public/book-view.js"), "utf8"), context);
  return { SPBookView: window.SPBookView, document, makeEl };
}

describe("reader tap-to-flag", () => {
  let env;
  let sqlite;

  beforeEach(async () => {
    const created = await createEnv();
    env = created.env;
    sqlite = created.sqlite;
  });

  it("lets a reader fetch flags, toggle them, and rejects a missing or invalid Origin", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const book = await publishBook(env, admin.cookie);
    const cat = book.tokens.find((token) => token.token === "cat");
    const reader = await login(env, "reader", READER_PASS);

    const opened = await api(env, `/api/books/${book.book.id}`, { cookie: reader.cookie });
    const openedBody = await opened.json();
    assert.equal(opened.status, 200);
    assert.equal(openedBody.session, null);
    assert.deepEqual(openedBody.flags, []);
    assert.equal(openedBody.sessions, undefined);

    const missingOrigin = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      origin: null,
      body: { page_num: 1, word_index: cat.word_index }
    });
    assert.equal(missingOrigin.status, 403);

    const badOrigin = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      origin: "https://evil.example",
      body: { page_num: 1, word_index: cat.word_index }
    });
    assert.equal(badOrigin.status, 403);

    const flagged = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    const flaggedBody = await flagged.json();
    assert.equal(flagged.status, 200);
    assert.equal(flaggedBody.session.status, "open");
    assert.equal(flaggedBody.flag.state, "needs_work");
    assert.equal(flaggedBody.flag.word, "cat");
    assert.equal(flaggedBody.flag.sentence_context, "The cat sat.");
    assert.equal(flaggedBody.flag.gap_type, "unknown");
    assert.equal(flaggedBody.flag.flagged_by, "reader");
    assert.equal(flaggedBody.flags.length, 1);

    const reused = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    const reusedBody = await reused.json();
    assert.equal(reused.status, 200);
    assert.equal(reusedBody.session.id, flaggedBody.session.id);
    assert.equal(reusedBody.flag.state, "undone");

    const again = await api(env, `/api/books/${book.book.id}`, { cookie: reader.cookie });
    const againBody = await again.json();
    assert.equal(againBody.session.id, flaggedBody.session.id);
    assert.equal(againBody.flags[0].state, "undone");

    const sessions = sqlite.prepare("SELECT id, status FROM read_sessions WHERE book_id = ?").all(book.book.id);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].status, "open");
  });

  it("blocks reader flags on draft books and keeps admin-only writes forbidden", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const draft = await publishBook(env, admin.cookie, { number: 2, status: "draft", title: "Draft Book" });
    const published = await publishBook(env, admin.cookie, { number: 3, title: "Open Book" });
    const cat = published.tokens.find((token) => token.token === "cat");

    const draftGet = await api(env, `/api/books/${draft.book.id}`, { cookie: reader.cookie });
    assert.equal(draftGet.status, 404);
    const draftFlag = await api(env, `/api/books/${draft.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: 1 }
    });
    assert.ok(draftFlag.status === 404 || draftFlag.status === 403);

    const opened = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: published.book.id }
    });
    const sessionId = (await opened.json()).session.id;

    const submit = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: reader.cookie,
      body: {}
    });
    assert.equal(submit.status, 403);

    const mood = await api(env, `/api/admin/sessions/${sessionId}/mood-taps`, {
      method: "POST",
      cookie: reader.cookie,
      body: { mood: "happy" }
    });
    assert.equal(mood.status, 403);

    const memo = await api(env, `/api/admin/sessions/${sessionId}/voice-memos`, {
      method: "POST",
      cookie: reader.cookie,
      body: { transcript: "The cat sat." }
    });
    assert.equal(memo.status, 403);

    const words = await api(env, "/api/admin/tracks/track-phonics/words", {
      method: "POST",
      cookie: reader.cookie,
      body: { word: "cat" }
    });
    assert.equal(words.status, 403);

    const level = await api(env, "/api/admin/tracks/track-phonics", {
      method: "PATCH",
      cookie: reader.cookie,
      body: { difficulty_level: 2 }
    });
    assert.equal(level.status, 403);

    const image = await uploadImage(env, `/api/admin/books/${published.book.id}/pages/1/image`, {
      cookie: reader.cookie,
      bytes: PNG_BYTES,
      contentType: "image/png"
    });
    assert.equal(image.status, 403);

    const adminFlag = await api(env, `/api/admin/sessions/${sessionId}/flags`, {
      method: "PUT",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    assert.equal(adminFlag.status, 403);
  });

  it("shows reader flags on the admin open session and starts a fresh session after submit", async () => {
    const admin = await login(env, "admin", ADMIN_PASS);
    const reader = await login(env, "reader", READER_PASS);
    const book = await publishBook(env, admin.cookie, { number: 4 });
    const cat = book.tokens.find((token) => token.token === "cat");

    const flagged = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    const flaggedBody = await flagged.json();
    assert.equal(flagged.status, 200);
    const sessionId = flaggedBody.session.id;

    const reused = await api(env, "/api/admin/sessions", {
      method: "POST",
      cookie: admin.cookie,
      body: { book_id: book.book.id }
    });
    assert.equal(reused.status, 200);
    assert.equal((await reused.json()).session.id, sessionId);

    const adminSession = await api(env, `/api/admin/sessions/${sessionId}`, { cookie: admin.cookie });
    const adminPayload = await adminSession.json();
    assert.equal(adminPayload.active_flags.length, 1);
    assert.equal(adminPayload.active_flags[0].word, "cat");
    assert.equal(adminPayload.active_flags[0].sentence_context, "The cat sat.");
    assert.equal(adminPayload.active_flags[0].flagged_by, "reader");

    const submitted = await api(env, `/api/admin/sessions/${sessionId}/submit`, {
      method: "POST",
      cookie: admin.cookie,
      body: { notes: "ok" }
    });
    assert.equal(submitted.status, 200);

    const afterSubmit = await api(env, `/api/books/${book.book.id}`, { cookie: reader.cookie });
    const afterBody = await afterSubmit.json();
    assert.equal(afterBody.session, null);
    assert.deepEqual(afterBody.flags, []);

    const nextFlag = await api(env, `/api/books/${book.book.id}/flags`, {
      method: "POST",
      cookie: reader.cookie,
      body: { page_num: 1, word_index: cat.word_index }
    });
    const nextBody = await nextFlag.json();
    assert.equal(nextFlag.status, 200);
    assert.notEqual(nextBody.session.id, sessionId);
    assert.equal(nextBody.session.status, "open");
    assert.equal(nextBody.flag.session_id, nextBody.session.id);
    assert.equal(nextBody.flag.state, "needs_work");

    const oldSession = sqlite.prepare("SELECT id, status, completed_at FROM read_sessions WHERE id = ?").get(sessionId);
    assert.equal(oldSession.status, "submitted");
    assert.ok(oldSession.completed_at);
    const oldFlags = sqlite.prepare("SELECT state, session_id FROM word_flags WHERE session_id = ?").all(sessionId);
    assert.equal(oldFlags.length, 1);
    assert.equal(oldFlags[0].state, "needs_work");
    const openCount = sqlite.prepare("SELECT COUNT(*) AS n FROM read_sessions WHERE book_id = ? AND status = 'open'").get(book.book.id);
    assert.equal(Number(openCount.n), 1);
  });

  it("renders tappable reader words and never shows an Open PDF link", () => {
    const { SPBookView, makeEl } = loadBookView();
    const root = makeEl("div");
    const toggles = [];
    const payload = {
      book: {
        id: "book-1",
        title: "Sample Book",
        pdf_drive_url: "https://example.test/sample.pdf"
      },
      pages: [{ page_num: 1, text: "The cat sat.", image_url: null }],
      tokens: [
        { page_num: 1, word_index: 0, token: "The", kind: "word" },
        { page_num: 1, word_index: 1, token: "cat", kind: "word" },
        { page_num: 1, word_index: 2, token: "sat", kind: "word" },
        { page_num: 1, word_index: 3, token: ".", kind: "punct" }
      ]
    };

    SPBookView.renderPage({
      root,
      payload,
      pageIndex: 0,
      mode: "reader",
      flags: [{ page_num: 1, word_index: 1, state: "needs_work" }],
      onToggleFlag(token, isFlagged) {
        toggles.push({ token: token.token, isFlagged });
      }
    });

    const buttons = root.querySelectorAll("button").filter((btn) => String(btn.className).includes("token-word"));
    assert.equal(buttons.length, 3);
    const catBtn = buttons.find((btn) => btn.getAttribute("data-word-index") === "1");
    assert.ok(catBtn);
    assert.equal(catBtn.getAttribute("aria-pressed"), "true");
    assert.match(catBtn.className, /token-flagged/);
    assert.match(catBtn.textContent, /Needs work/);
    assert.match(catBtn.textContent, /✎/);
    catBtn.click();
    assert.deepEqual(toggles, [{ token: "cat", isFlagged: true }]);

    const htmlish = root.textContent;
    assert.doesNotMatch(htmlish, /Open PDF/);
    const links = [];
    (function collect(node) {
      if (node.tagName === "A") links.push(node);
      (node.childNodes || []).forEach(collect);
    })(root);
    assert.equal(links.length, 0);
    assert.equal(root.querySelectorAll(".admin-image-tools").length, 0);
  });
});
