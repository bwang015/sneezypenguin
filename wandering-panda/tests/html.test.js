const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const GAME = fs.readFileSync(path.join(ROOT, "wandering-panda/index.html"), "utf8");
const HOME = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(ROOT, "wandering-panda/wp_core.js"), "utf8");
const BEACON =
  "<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"129a6f3ca7f748bf9589964afd510221\"}'></script><!-- End Cloudflare Web Analytics -->";

describe("HTML guardrails", () => {
  it("keeps the Cloudflare beacon immediately before </body> on both pages", () => {
    assert.ok(GAME.includes(BEACON + "</body>"));
    assert.ok(HOME.includes(BEACON + "</body>"));
    assert.equal(GAME.split("cloudflareinsights.com/beacon.min.js").length - 1, 1);
    assert.equal(HOME.split("cloudflareinsights.com/beacon.min.js").length - 1, 1);
  });

  it("links the home page to /wandering-panda/", () => {
    assert.match(HOME, /url:\s*"\/wandering-panda\/"/);
    assert.match(HOME, /Wandering Panda/);
  });

  it("has no reset or clear-progress button", () => {
    const blob = GAME + "\n" + CORE;
    assert.equal(/reset\s*progress/i.test(blob), false);
    assert.equal(/clear\s*progress/i.test(blob), false);
    assert.equal(/>\s*Reset\s*</i.test(GAME), false);
  });

  it("loads the shared core module and stays free of personal names", () => {
    assert.match(GAME, /src="wp_core\.js"/);
    const publicText = GAME + "\n" + CORE + "\n" + HOME;
    assert.equal(/Boyang/i.test(publicText), false);
    assert.equal(/school name/i.test(publicText), false);
  });

  it("pushes progress with dirty-key snapshots and a 10 second timeout", () => {
    assert.match(GAME, /WP\.createDirtySync\(\)/);
    assert.match(GAME, /dirtySync\.markAll\(progress\)/);
    assert.match(GAME, /\}, 10000\)/);
    assert.match(CORE, /function createDirtySync/);
  });

  it("pairs rating and sync states with icons, labels, and distinct borders", () => {
    assert.match(GAME, /✓ Got it/);
    assert.match(GAME, /~ Shaky/);
    assert.match(GAME, /✗ Missed/);
    assert.match(GAME, /Sign in to sync/);
    assert.match(GAME, /Synced/);
    assert.match(GAME, /Offline/);
    assert.match(GAME, /border:\s*3px dashed/);
    assert.match(GAME, /border:\s*3px dotted/);
  });
});
