import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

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
  vm.runInContext(readFileSync(join(rootDir, "public/book-view.js"), "utf8"), context);
  return { SPBookView: window.SPBookView, document, makeEl, body };
}

function samplePayload() {
  return {
    book: {
      id: "book-1",
      title: "Sample Book",
      pdf_drive_url: "https://example.test/sample.pdf"
    },
    pages: [
      { page_num: 1, text: "The cat sat.", image_url: "https://example.test/cat.png" },
      { page_num: 2, text: "The sun is hot.", image_url: null }
    ],
    tokens: [
      { page_num: 1, word_index: 0, token: "The", kind: "word" },
      { page_num: 1, word_index: 1, token: "cat", kind: "word" },
      { page_num: 1, word_index: 2, token: "sat", kind: "word" },
      { page_num: 1, word_index: 3, token: ".", kind: "punct" },
      { page_num: 2, word_index: 0, token: "The", kind: "word" },
      { page_num: 2, word_index: 1, token: "sun", kind: "word" },
      { page_num: 2, word_index: 2, token: "is", kind: "word" },
      { page_num: 2, word_index: 3, token: "hot", kind: "word" },
      { page_num: 2, word_index: 4, token: ".", kind: "punct" }
    ]
  };
}

function findToggle(root) {
  return root.querySelectorAll("button").find((btn) => String(btn.className).includes("fullscreen-toggle"));
}

function findPageTurn(root, label) {
  return root.querySelectorAll("button").find((btn) => btn.getAttribute("aria-label") === label);
}

function collectTags(node, tag, found = []) {
  if (node.tagName === tag) found.push(node);
  (node.childNodes || []).forEach((child) => collectTags(child, tag, found));
  return found;
}

describe("book view full screen reading mode", () => {
  it("renders an accessible Full Screen toggle and switches to Exit Full Screen", () => {
    const { SPBookView, makeEl, body } = loadBookView();
    const root = makeEl("div");
    root.className = "book-view";
    SPBookView.renderPage({
      root,
      payload: samplePayload(),
      pageIndex: 0,
      mode: "reader",
      flags: [],
      onToggleFlag() {},
      onPrev() {},
      onNext() {}
    });

    const toggle = findToggle(root);
    assert.ok(toggle);
    assert.equal(toggle.getAttribute("aria-pressed"), "false");
    assert.equal(toggle.getAttribute("aria-label"), "Full Screen");
    assert.match(toggle.textContent, /Full Screen/);
    assert.match(toggle.textContent, /⛶/);
    assert.equal(String(body.className).includes("book-fullscreen-mode"), false);

    toggle.click();
    const active = findToggle(root);
    assert.ok(active);
    assert.equal(active.getAttribute("aria-pressed"), "true");
    assert.equal(active.getAttribute("aria-label"), "Exit Full Screen");
    assert.match(active.textContent, /Exit Full Screen/);
    assert.equal(SPBookView.isFullscreen(), true);
    assert.equal(String(body.className).includes("book-fullscreen-mode"), true);
    assert.equal(String(root.className).includes("book-fullscreen"), true);
  });

  it("keeps Full Screen across page turns and exits on Escape or unmount", () => {
    const { SPBookView, document, makeEl, body } = loadBookView();
    const root = makeEl("div");
    root.className = "book-view";
    const state = { pageIndex: 0 };
    const payload = samplePayload();

    function render() {
      SPBookView.renderPage({
        root,
        payload,
        pageIndex: state.pageIndex,
        mode: "reader",
        flags: [],
        onToggleFlag() {},
        onPrev() {
          state.pageIndex -= 1;
          render();
        },
        onNext() {
          state.pageIndex += 1;
          render();
        }
      });
    }

    render();
    findToggle(root).click();
    assert.equal(SPBookView.isFullscreen(), true);

    findPageTurn(root, "Next page").click();
    assert.equal(state.pageIndex, 1);
    assert.equal(SPBookView.isFullscreen(), true);
    assert.equal(findToggle(root).getAttribute("aria-pressed"), "true");
    assert.match(root.textContent, /Page 2 of 2/);
    assert.equal(String(body.className).includes("book-fullscreen-mode"), true);

    findPageTurn(root, "Previous page").click();
    assert.equal(state.pageIndex, 0);
    assert.equal(SPBookView.isFullscreen(), true);

    document.listeners.keydown({
      key: "Escape",
      target: { tagName: "DIV" },
      preventDefault() {},
      altKey: false,
      ctrlKey: false,
      metaKey: false
    });
    assert.equal(SPBookView.isFullscreen(), false);
    assert.equal(findToggle(root).getAttribute("aria-pressed"), "false");
    assert.equal(String(body.className).includes("book-fullscreen-mode"), false);
    assert.equal(String(root.className).includes("book-fullscreen"), false);

    findToggle(root).click();
    assert.equal(SPBookView.isFullscreen(), true);
    SPBookView.unmount();
    assert.equal(SPBookView.isFullscreen(), false);
    assert.equal(String(body.className).includes("book-fullscreen-mode"), false);
    assert.equal(String(root.className).includes("book-fullscreen"), false);
  });

  it("keeps Prev/Next and tap-to-flag working in Full Screen without PDF or reset", () => {
    const { SPBookView, makeEl } = loadBookView();
    const root = makeEl("div");
    root.className = "book-view";
    const turns = [];
    const toggles = [];
    const payload = samplePayload();
    const state = { pageIndex: 0, flags: [] };

    function render() {
      SPBookView.renderPage({
        root,
        payload,
        pageIndex: state.pageIndex,
        mode: "reader",
        flags: state.flags,
        onToggleFlag(token, isFlagged) {
          toggles.push({ token: token.token, isFlagged });
        },
        onPrev() {
          turns.push("prev");
          state.pageIndex -= 1;
          render();
        },
        onNext() {
          turns.push("next");
          state.pageIndex += 1;
          render();
        }
      });
    }

    render();
    findToggle(root).click();
    assert.equal(SPBookView.isFullscreen(), true);

    findPageTurn(root, "Next page").click();
    assert.deepEqual(turns, ["next"]);
    assert.equal(SPBookView.isFullscreen(), true);
    findPageTurn(root, "Previous page").click();
    assert.deepEqual(turns, ["next", "prev"]);

    const catBtn = root.querySelectorAll("button").find((btn) => btn.getAttribute("data-word-index") === "1");
    assert.ok(catBtn);
    catBtn.click();
    assert.deepEqual(toggles, [{ token: "cat", isFlagged: false }]);

    state.flags = [{ page_num: 1, word_index: 1, state: "needs_work" }];
    render();
    const flagged = root.querySelectorAll("button").find((btn) => btn.getAttribute("data-word-index") === "1");
    assert.equal(flagged.getAttribute("aria-pressed"), "true");
    assert.match(flagged.className, /token-flagged/);
    assert.match(flagged.textContent, /Needs work/);
    assert.match(flagged.textContent, /✎/);
    flagged.click();
    assert.deepEqual(toggles[1], { token: "cat", isFlagged: true });

    assert.doesNotMatch(root.textContent, /Open PDF/);
    assert.doesNotMatch(root.textContent, /Reset/);
    assert.equal(collectTags(root, "A").length, 0);
    const resetButtons = root.querySelectorAll("button").filter((btn) => /reset/i.test(btn.textContent));
    assert.equal(resetButtons.length, 0);
    assert.equal(SPBookView.isFullscreen(), true);
  });
});
