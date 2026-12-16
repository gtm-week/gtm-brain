// Transport independent. Both clients discard the entire read on a changed
// permission set, failed page or stale final check. No persistent cache.
export async function readActivity(read, params = {}) {
  const request = (extra) =>
    read("activity?" + new URLSearchParams({ ...params, ...extra }));
  const records = [],
    ids = new Set(),
    cursors = new Set();
  let page, next, seal, total;
  do {
    page = await request(next ? { after: next } : {});
    if (
      page.version !== 1 ||
      !page.seal ||
      !Array.isArray(page.records) ||
      (seal && (seal !== page.seal || page.total !== total))
    )
      throw Error("Activity changed");
    seal = page.seal;
    total = page.total;
    for (const record of page.records) {
      if (!record.id || ids.has(record.id)) throw Error("Activity changed");
      ids.add(record.id);
      records.push(record);
    }
    next = page.next;
    if (next) {
      if (!page.records.length || typeof next !== "string" || cursors.has(next))
        throw Error("Activity changed");
      cursors.add(next);
    }
  } while (next);
  // Older version 1 services did not include a count.
  if (total !== undefined && records.length !== total)
    throw Error("Activity changed");
  if ((await request({ after: seal, check: "1" })).seal !== seal)
    throw Error("Activity changed");
  return { ...page, records };
}

export function runStatus(record, now) {
  const d = record.data;
  if (record.kind !== "occurrence") return d.state;
  if (d.startedAt || d.state === "paused") return d.state;
  if (Date.parse(d.expectedAt) > Date.parse(now)) return "scheduled";
  return Date.parse(d.coveredFrom) <= Date.parse(d.expectedAt) &&
    Date.parse(d.coveredThrough) >= Date.parse(d.expectedAt)
    ? "missed"
    : "unknown";
}

export function breakdown(d) {
  const c = d.counts;
  return [
    d.total + " entries",
    c.finished + " completed",
    c.failed + " failed",
    c.excluded + " excluded",
    c.stopped + " stopped",
    d.enrollments + " enrollments",
    d.partial ? "partial coverage" : "reconciled",
  ].join(" · ");
}

// Completion is a runtime signal. Only an explicit, sourced report can
// quantify outcomes, including zeros. Never infer a send from a draft.
export function reportedResults({ results, evidence }) {
  if (results === undefined) return "";
  const fields = ["qualified", "drafts", "enrollments", "sends"];
  if (
    !Array.isArray(evidence) ||
    !evidence.length ||
    !fields.every((key) => Number.isSafeInteger(results?.[key]) && results[key] >= 0)
  )
    return "Reported results incomplete";
  const count = (name) =>
    results[name] + " " + (results[name] === 1 ? name.slice(0, -1) : name);
  return [
    results.qualified + " qualified",
    count("drafts"),
    count("enrollments"),
    count("sends"),
  ].join(" · ");
}
