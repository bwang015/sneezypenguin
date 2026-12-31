const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const WP = require("../wp_core.js");

const GAME = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const CORE = fs.readFileSync(path.join(__dirname, "../wp_core.js"), "utf8");
const BEACON =
  "<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"129a6f3ca7f748bf9589964afd510221\"}'></script><!-- End Cloudflare Web Analytics -->";

beforeEach(() => {
  WP.setClock(() => "2026-12-26");
});

afterEach(() => {
  WP.resetClock();
});

describe("dirty-key progress sync", () => {
  it("tracks dirty hanzi keys across rating, read-tap, and listen-replay mutations", () => {
    const dirty = WP.createDirtySync();
    let progress = WP.emptyProgress();
    progress = WP.rateCard(progress, { hanzi: "护照", city: "beijing" }, "got_it", false).progress;
    dirty.mark("护照");
    progress = WP.addWeakFromRead(progress, { hanzi: "您好", city: "shanghai" }).progress;
    dirty.mark("您好");
    progress = WP.addListenReplay(progress, { hanzi: "尾号", city: "shanghai" }).progress;
    dirty.mark("尾号");
    assert.deepEqual(dirty.dirtyKeys().sort(), ["尾号", "您好", "护照"].sort());
    assert.equal(dirty.isDirty("护照"), true);
  });

  it("sends only dirty items on an incremental snapshot and all items on a full snapshot", () => {
    const dirty = WP.createDirtySync();
    let progress = WP.emptyProgress();
    progress = WP.rateCard(progress, { hanzi: "护照", city: "beijing" }, "got_it", false).progress;
    progress = WP.rateCard(progress, { hanzi: "菜单", city: "chengdu" }, "shaky", false).progress;
    dirty.mark("护照");
    const incremental = dirty.snapshot(progress, false);
    assert.deepEqual(incremental.keys, ["护照"]);
    assert.equal(incremental.items.length, 1);
    assert.equal(incremental.items[0].hanzi, "护照");
    const full = dirty.snapshot(progress, true);
    assert.equal(full.items.length, 2);
    assert.deepEqual(full.keys.sort(), ["护照", "菜单"].sort());
  });

  it("keeps a key dirty when it is mutated again while a push is in flight", () => {
    const dirty = WP.createDirtySync();
    let progress = WP.emptyProgress();
    progress = WP.rateCard(progress, { hanzi: "护照", city: "beijing" }, "got_it", false).progress;
    dirty.mark("护照");
    const snap = dirty.snapshot(progress, false);
    progress = WP.rateCard(progress, { hanzi: "护照", city: "beijing" }, "shaky", false).progress;
    dirty.mark("护照");
    dirty.ack(snap);
    assert.equal(dirty.isDirty("护照"), true);
    const retry = dirty.snapshot(progress, false);
    assert.equal(retry.items[0].shaky_count, 1);
    assert.equal(retry.items[0].got_it_count, 1);
  });

  it("clears only unmodified keys after a successful ack, including after a full push", () => {
    const dirty = WP.createDirtySync();
    let progress = WP.emptyProgress();
    progress = WP.rateCard(progress, { hanzi: "护照", city: "beijing" }, "got_it", false).progress;
    progress = WP.rateCard(progress, { hanzi: "菜单", city: "chengdu" }, "missed", false).progress;
    dirty.markAll(progress);
    const snap = dirty.snapshot(progress, true);
    progress = WP.addWeakFromRead(progress, { hanzi: "菜单", city: "chengdu" }).progress;
    dirty.mark("菜单");
    dirty.ack(snap);
    assert.equal(dirty.isDirty("护照"), false);
    assert.equal(dirty.isDirty("菜单"), true);
  });

  it("retains dirty keys when a push fails so the next snapshot retries them", () => {
    const dirty = WP.createDirtySync();
    let progress = WP.emptyProgress();
    progress = WP.rateCard(progress, { hanzi: "护照", city: "beijing" }, "missed", false).progress;
    dirty.mark("护照");
    const snap = dirty.snapshot(progress, false);
    assert.equal(snap.items.length, 1);
    // Failure path does not ack.
    assert.equal(dirty.isDirty("护照"), true);
    const retry = dirty.snapshot(progress, false);
    assert.deepEqual(retry.keys, ["护照"]);
  });

  it("returns an empty item list when there is nothing to push", () => {
    const dirty = WP.createDirtySync();
    const progress = WP.emptyProgress();
    assert.deepEqual(dirty.snapshot(progress, false).items, []);
    assert.deepEqual(dirty.snapshot(progress, true).items, []);
    progress.items["护照"] = WP.emptyItem("护照", "beijing");
    assert.deepEqual(dirty.snapshot(progress, false).items, []);
    assert.equal(dirty.snapshot(progress, true).items.length, 1);
  });

  it("splits more than 200 items into sequential chunks of at most 200", async () => {
    const dirty = WP.createDirtySync();
    const progress = WP.emptyProgress();
    for (let i = 0; i < 201; i++) {
      const hanzi = "字" + i;
      progress.items[hanzi] = WP.emptyItem(hanzi, "beijing");
      dirty.mark(hanzi);
    }
    const snap = dirty.snapshot(progress, true);
    assert.equal(WP.SYNC_CHUNK, 200);
    assert.equal(snap.items.length, 201);
    const chunks = WP.chunkSnapshot(snap);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].items.length, 200);
    assert.equal(chunks[1].items.length, 1);
    const sent = [];
    const result = await WP.pushDirtyChunks(dirty, snap, async (chunk) => {
      sent.push(chunk.items.length);
      return { ok: true, status: 200 };
    });
    assert.equal(result.ok, true);
    assert.deepEqual(sent, [200, 1]);
    assert.equal(dirty.dirtyKeys().length, 0);
  });

  it("keeps remaining keys dirty when a later chunk fails", async () => {
    const dirty = WP.createDirtySync();
    const progress = WP.emptyProgress();
    for (let i = 0; i < 201; i++) {
      const hanzi = "词" + i;
      progress.items[hanzi] = WP.emptyItem(hanzi, "shanghai");
      dirty.mark(hanzi);
    }
    const snap = dirty.snapshot(progress, false);
    let calls = 0;
    const result = await WP.pushDirtyChunks(dirty, snap, async () => {
      calls += 1;
      if (calls === 1) return { ok: true, status: 200 };
      return { ok: false, status: 503 };
    });
    assert.equal(result.ok, false);
    assert.equal(calls, 2);
    assert.equal(dirty.dirtyKeys().length, 1);
    assert.equal(dirty.isDirty(snap.keys[200]), true);
    assert.equal(dirty.isDirty(snap.keys[0]), false);
  });

  it("does not clear a chunk key that was mutated while that chunk was in flight", async () => {
    const dirty = WP.createDirtySync();
    const progress = WP.emptyProgress();
    for (let i = 0; i < 201; i++) {
      const hanzi = "变" + i;
      progress.items[hanzi] = WP.emptyItem(hanzi, "chengdu");
      dirty.mark(hanzi);
    }
    const snap = dirty.snapshot(progress, true);
    const firstKey = snap.keys[0];
    const result = await WP.pushDirtyChunks(dirty, snap, async (chunk, index) => {
      if (index === 0) dirty.mark(firstKey);
      return { ok: true, status: 200 };
    });
    assert.equal(result.ok, true);
    assert.equal(dirty.isDirty(firstKey), true);
    assert.equal(dirty.isDirty(snap.keys[1]), false);
    assert.equal(dirty.isDirty(snap.keys[200]), false);
  });
});

describe("sync wiring in the game page", () => {
  it("uses a 10000 ms timeout for progress pushes and skips empty item posts", () => {
    assert.match(GAME, /fetchTimeout\(WP\.API_BASE \+ "\/api\/wp\/progress", \{[\s\S]*?method: "POST"[\s\S]*?\}, 10000\)/);
    assert.equal(/api\/wp\/progress"[\s\S]{0,180}4000/.test(GAME), false);
    assert.match(GAME, /if \(!snap\.items\.length\)/);
    assert.match(GAME, /setSync\("synced"\)/);
    assert.match(GAME, /pushProgress\(true\)/);
    assert.match(GAME, /pushProgress\(false\)/);
    assert.match(GAME, /WP\.pushDirtyChunks\(dirtySync, snap/);
    assert.match(GAME, /JSON\.stringify\(\{ items: chunk\.items \}\)/);
    assert.equal(WP.SYNC_CHUNK, 200);
    assert.match(GAME, /noteProgressChange\(word\.hanzi\)/);
    assert.match(GAME, /noteProgressChange\(token\.hanzi\)/);
    assert.match(GAME, /noteProgressChange\(clip\.keyHanzi\)/);
    assert.match(CORE, /removed_days/);
    assert.match(CORE, /demoted_on/);
  });

  it("keeps the Cloudflare Web Analytics beacon immediately before </body>", () => {
    assert.ok(GAME.includes(BEACON + "</body>"));
    assert.equal(GAME.split("cloudflareinsights.com/beacon.min.js").length - 1, 1);
  });
});
