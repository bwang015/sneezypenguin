import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateGate, localDateInZone } from "../src/gate.js";

describe("daily gate", () => {
  it("uses the America/Los_Angeles local calendar date", () => {
    const utcMorning = new Date("2026-12-20T07:30:00.000Z");
    assert.equal(localDateInZone(utcMorning), "2026-12-19");
    const utcAfternoon = new Date("2026-12-20T20:00:00.000Z");
    assert.equal(localDateInZone(utcAfternoon), "2026-12-20");
  });

  it("blocks paused, daily cap, and missing feedback", () => {
    const track = { generation_paused: 1 };
    assert.equal(evaluateGate({ track, localDate: "2026-12-20" }).decision, "skipped_paused");

    const open = { generation_paused: 0 };
    assert.equal(
      evaluateGate({ track: open, localDate: "2026-12-20", existingRun: { id: "run-1" } }).decision,
      "skipped_daily_cap"
    );
    assert.equal(
      evaluateGate({
        track: open,
        localDate: "2026-12-20",
        latestPublishedBook: { id: "book-1" },
        submittedSession: null
      }).decision,
      "skipped_no_feedback"
    );
    assert.equal(
      evaluateGate({
        track: open,
        localDate: "2026-12-20",
        latestPublishedBook: { id: "book-1" },
        submittedSession: { id: "session-1" }
      }).allowed,
      true
    );
  });
});
