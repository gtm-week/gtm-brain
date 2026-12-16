// The engineer edits one field of a versioned team policy. Credentials stay in
// the device profile. Folder workflows and workspace approvals are separate.
import { randomUUID } from "node:crypto";
import { connection, marker } from "./company-activity.mjs";
import { readSession } from "./brain.mjs";
import { excludeFromCapture } from "./capture.mjs";
import { workflowsOff } from "./workflows.mjs";

export async function companyWorkflow(root, { action, minimum, preview }) {
  if (process.env.GTM_BRAIN_RUN || workflowsOff(root))
    throw Error(
      "Team workflows require an interactive brain with workflows enabled.",
    );
  const device = connection(root);
  if (!device || device.error || !device.desk)
    throw Error("Use an enrolled company folder on this device.");
  const url = device.origin + "/api/v1/companies/" + device.company + "/";
  async function request(path, body, key = randomUUID()) {
    const response = await fetch(url + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        authorization: "Bearer " + device.token,
        "content-type": "application/json",
        "idempotency-key": key,
      },
      body: body && JSON.stringify(body),
    }).catch(() => null);
    if (!response)
      throw Error("Service unavailable. Check team_status before retrying.");
    if (!response.ok)
      throw Error(
        "Team workflow HTTP " +
          response.status +
          (response.status === 409
            ? ". Refresh and preview the current draft."
            : ". Check enrollment, permissions and the tested rule."),
      );
    return response.json();
  }
  async function read() {
    const { company, actor, records } = await request("snapshot");
    if (
      company.id !== device.company ||
      actor.id !== device.actor ||
      actor.role !== "engineer"
    )
      throw Error(
        "This device requires the matching company engineer account.",
      );
    const { activePublication, paused } = company.settings;
    const draft = records.find((r) => r.kind === "draft" && r.id === "draft");
    const active = records.find(
      (r) => r.kind === "publication" && r.id === activePublication,
    );
    if (!draft || (activePublication && !active))
      throw Error("Workflow unavailable to this account.");
    const first = records
      .filter(
        (r) => active && r.kind === "run" && r.data.publication === active.id,
      )
      .sort(
        (a, b) =>
          a.data.receiptAt.localeCompare(b.data.receiptAt) ||
          a.id.localeCompare(b.id),
      )[0];
    const decision =
      first &&
      records.find(
        (r) => r.kind === "decision" && r.id === first.data.decision,
      );
    const lines = [
      marker,
      "Company " + company.id + " | " + (paused ? "Paused" : "Running"),
      "Draft revision " +
        draft.revision +
        " | minimum " +
        (draft.data.spec.policy.qualification.minimum ?? "category"),
      ...(active
        ? [
            "Publication " +
              active.id +
              " | version " +
              active.data.version +
              " | " +
              active.data.digest,
            "Active minimum " +
              (active.data.spec.policy.qualification.minimum ?? "category"),
          ]
        : ["No active publication"]),
      first
        ? "First run " +
          first.id +
          " | " +
          first.data.receiptAt +
          " | " +
          first.data.state
        : "No run observed for this publication",
      ...(decision
        ? [
            "Decision " +
              decision.id +
              " | " +
              decision.data.branch +
              " | work " +
              (decision.data.handoffs.join(", ") || "none"),
          ]
        : []),
    ];
    return { draft, active, paused, lines };
  }
  const current = await read();
  excludeFromCapture(root, readSession(root)?.session_id);
  if (action === "team_status") return current.lines.join("\n");
  if (action === "team_preview") {
    const spec = structuredClone(current.draft.data.spec);
    const q = spec.policy.qualification;
    if (
      q.kind !== "score" ||
      !Number.isInteger(minimum) ||
      minimum < 0 ||
      minimum > 100
    )
      throw Error(
        "Choose a numeric scoring workflow and an integer minimum from 0 to 100.",
      );
    if (q.minimum !== minimum) {
      q.minimum = minimum;
      spec.version++;
      await request("draft", {
        spec,
        expectedRevision: current.draft.revision,
      });
    }
    const test = await request("publications/preview", { spec });
    return [
      marker,
      "Preview " + test.id + " | minimum " + minimum + " | " + test.data.digest,
      "Draft only. Recipient " +
        test.data.recipient +
        " | external effects " +
        test.data.externalEffects,
      ...test.data.cases.map(
        (c) =>
          c.name +
          " | " +
          c.decision.branch +
          " | " +
          c.decision.reasons.join(", "),
      ),
    ].join("\n");
  }
  if (action === "team_publish") {
    if (typeof preview !== "string" || !/^preview-[0-9a-f-]{36}$/.test(preview))
      throw Error("Use the exact ID returned by team_preview.");
    const published = await request(
      "publications",
      { previewId: preview },
      "publish-" + preview,
    );
    const latest = await read();
    if (latest.active?.id !== published.id)
      throw Error(
        "That preview was already published and has since been replaced. Check team_status.",
      );
    return latest.lines.join("\n");
  }
  if (!["team_pause", "team_resume"].includes(action))
    throw Error("Unknown team workflow action.");
  const paused = action === "team_pause";
  if (!!current.paused !== paused)
    await request("publications/pause", { paused });
  return (await read()).lines.join("\n");
}
