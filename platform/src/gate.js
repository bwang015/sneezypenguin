export const GATE_TIME_ZONE = "America/Los_Angeles";

export function localDateInZone(date = new Date(), timeZone = GATE_TIME_ZONE) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

export function evaluateGate({ track, localDate, existingRun, latestPublishedBook, submittedSession }) {
  if (!track) {
    return { allowed: false, decision: "failed", reason: "Track not found.", local_date: localDate };
  }
  if (Number(track.generation_paused) === 1) {
    return {
      allowed: false,
      decision: "skipped_paused",
      reason: "Generation is paused for this track.",
      local_date: localDate,
      gate_book_id: latestPublishedBook ? latestPublishedBook.id : null
    };
  }
  if (existingRun) {
    return {
      allowed: false,
      decision: "skipped_daily_cap",
      reason: "A book was already started or generated for this local date.",
      local_date: localDate,
      gate_book_id: latestPublishedBook ? latestPublishedBook.id : null
    };
  }
  if (latestPublishedBook && !submittedSession) {
    return {
      allowed: false,
      decision: "skipped_no_feedback",
      reason: "The latest published book still needs a submitted reading session.",
      local_date: localDate,
      gate_book_id: latestPublishedBook.id
    };
  }
  return {
    allowed: true,
    decision: "started",
    reason: "Gate is open.",
    local_date: localDate,
    gate_book_id: latestPublishedBook ? latestPublishedBook.id : null
  };
}
