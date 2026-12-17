// Connected dashboard only. The caller cannot supply a URL, method, file,
// actor, credential, tool name or company API path.
import { connection, dashboardActivity } from "../lib/company-activity.mjs";
import { openDatabase } from "../lib/memory-index-store.mjs";
import { lstatSync, realpathSync } from "node:fs";
import { relative, isAbsolute, sep } from "node:path";

const validText = (s, n = 4000) => typeof s === "string" && s.length <= n;
const bad = (status = 422, error = "Check the review fields.") => ({
  status,
  body: { error },
});
function appendReview(b, root, data, input, key) {
  const {
    target,
    revision,
    note,
    status,
    outcome,
    owner,
    due,
    references = [],
  } = input;
  if (!b.reviews || b.reviewOwner !== b.actor || !data.canReview)
    return bad(403);
  const path = realpathSync(b.reviews);
  const rel = relative(realpathSync(root), path);
  const stat = lstatSync(b.reviews);
  if (
    !rel.startsWith(".." + sep) ||
    isAbsolute(rel) ||
    !stat.isFile() ||
    stat.nlink !== 1 ||
    (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    return bad(403);
  const visible = (id) => data.records.some((r) => r.id === id);
  if (
    !visible(target) ||
    !Array.isArray(references) ||
    references.length > 12 ||
    !references.every(visible)
  )
    return bad(404, "Source unavailable.");
  if (
    !Number.isInteger(revision) ||
    revision < 0 ||
    !validText(note) ||
    !note.trim() ||
    !validText(owner, 150) ||
    !owner.trim() ||
    !validText(outcome, 150) ||
    !["Open", "Kept", "Reviewed", "Snoozed"].includes(status) ||
    !validText(due, 10) ||
    (due &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(due) ||
        !Number.isFinite(Date.parse(due)) ||
        new Date(due).toISOString().slice(0, 10) !== due)) ||
    (status === "Snoozed" && !due)
  )
    return bad();
  const id = "desk:" + b.company + ":" + target;
  const db = openDatabase(path);
  try {
    db.exec("BEGIN IMMEDIATE");
    const latest = db
      .prepare(
        "SELECT revision,body FROM reviews WHERE id=? ORDER BY revision DESC LIMIT 1",
      )
      .get(id);
    const body = JSON.stringify({
      target,
      author: b.actor,
      company: b.company,
      note,
      status,
      owner,
      outcome,
      due,
      references,
      key,
    });
    if (latest?.body !== body) {
      if ((latest?.revision ?? 0) !== revision)
        return bad(
          409,
          "A newer review exists. Check its history before editing again.",
        );
      db.prepare(
        "INSERT INTO reviews(id,revision,at,body) VALUES(?,?,?,?)",
      ).run(id, revision + 1, new Date().toISOString(), body);
    }
    db.exec("COMMIT");
    return { status: 200, body: { saved: true } };
  } finally {
    db.close();
  }
}
export async function deskAction(root, req, host, token) {
  if (
    process.env.GTM_BRAIN_RUN ||
    req.headers.origin !== "http://" + host ||
    (req.headers["sec-fetch-site"] &&
      req.headers["sec-fetch-site"] !== "same-origin") ||
    req.headers["x-gtm-brain-token"] !== token ||
    req.headers["content-type"] !== "application/json"
  )
    return bad(403);
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 24000) return bad(413);
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return bad(400);
  }
  const { project = "", company, input, key } = value || {};
  const b = connection(root);
  if (
    !b ||
    b.error ||
    !b.desk ||
    b.company !== company ||
    !validText(project, 120) ||
    !validText(key, 90) ||
    !key ||
    !input ||
    typeof input !== "object"
  )
    return bad(403);
  const data = await dashboardActivity(root, project);
  if (data.company.id !== b.company || data.actor.id !== b.actor)
    return bad(403);
  if (input.action === "private")
    return project ? bad(403) : appendReview(b, root, data, input, key);
  const row = data.records.find((r) => r.id === input.target);
  if (!row) return bad(404, "This record is no longer available.");
  const archive = input.action === "transcript";
  if (
    archive &&
    (row.kind !== "appointment" ||
      row.data.retention !== "stored" ||
      row.data.status !== "confirmed" ||
      !/^appointment:[a-z0-9-]+$/.test(row.id))
  )
    return bad(403);
  if (
    !archive &&
    (!data.canPrepare ||
      ![
        "request",
        "assign",
        "book",
        "prepare",
        "missed",
        "notes",
        "proposal",
        "review",
        "outbound",
        "preference",
      ].includes(input.action))
  )
    return bad(403);
  const headers = { authorization: "Bearer " + b.token };
  const result = await fetch(
    b.origin +
      "/api/v1/companies/" +
      b.company +
      "/" +
      (archive ? "archive/" + row.id : "desk"),
    {
      method: archive ? "GET" : "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(5500),
      headers: archive
        ? headers
        : {
            ...headers,
            "content-type": "application/json",
            "idempotency-key": key,
          },
      body: archive ? undefined : JSON.stringify(input),
    },
  );
  const payload = await result.json();
  if (!result.ok)
    return bad(result.status, payload.error || "Unable to save this change.");
  return {
    status: 200,
    body: archive ? { segments: payload.segments } : { id: payload.id },
  };
}
