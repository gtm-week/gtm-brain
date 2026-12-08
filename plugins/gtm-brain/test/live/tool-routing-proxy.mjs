// Evaluation-only proxy: production MCP operations scoped to one synthetic brain,
// plus a harmless simulated computer-use alternative. No application UI is accessed.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { meetingFixtureTools, meetingFixtureResult, upcomingCalendarTool, upcomingCalendarResult } from './meeting-source-fixture.mjs';
import { hubspotWriteTools, createHubspotWriteFixture } from './hubspot-write-fixture.mjs';
import { attioWriteTools, createAttioWriteFixture } from './attio-write-fixture.mjs';
import { crmFixtureTools, crmFixtureResult } from './crm-search-fixture.mjs';
import { listContexts } from "../../lib/brain.mjs";
import { host } from "../../lib/host.mjs";

export const BASE_ALLOWED_TOOLS = new Set([
  "memory_index", "check_environment", "list_projects", "update_entity", "merge_entities", "archive_entity", "undo_entity_merge",
  "meeting_overview", "render_dashboard", "open_dashboard", "entity_facts", "compile_entity", "customer_overview", "list_objects", "describe_object",
  "query", "remember", "recall", "load_context", "list_contexts", "who_is", "where_we_are", "onboarding_question",
  "compile_facts", "compile_apply", "new_context", "fork_context", "edit_context", "archive_context", "add_name", "interact", "propose_interaction",
  "question", "configuration_question", "ask_person", "approve_change", "check_tools", "mark_tool", "guideline", "document", "skill", "workflow",
]);

export function buildAllowedTools({ meetingFixture = "", extraAllow = process.env.GTM_BRAIN_EVAL_ALLOW || "" } = {}) {
  const allowed = new Set(BASE_ALLOWED_TOOLS);
  if (meetingFixture === "projects") allowed.add("link_project");
  if (String(meetingFixture).startsWith("onboarding")) allowed.add("setup_brain");
  for (const name of String(extraAllow).split(",").map(s => s.trim()).filter(Boolean)) allowed.add(name);
  return allowed;
}

export const ALLOWED_TOOLS = buildAllowedTools({ meetingFixture: "onboarding" });

export function pickFormAnswer(requestedSchema = {}, answerPattern = "") {
  const props = requestedSchema?.properties || {};
  const options = props.selection?.enum || props.selection?.items?.enum || props.choice?.enum || [];
  const re = answerPattern ? new RegExp(answerPattern, "i") : null;
  const pick = options.find(o => re && re.test(o)) || options[0] || null;
  let content;
  if (props.choice) {
    content = pick
      ? { choice: pick, ...(props.your_answer ? { your_answer: "" } : {}) }
      : (props.your_answer ? { your_answer: "yes" } : {});
  } else if ("answer" in props && !props.selection) {
    content = { answer: "yes" };
  } else {
    content = pick
      ? (props.selection?.type === "array" ? { selection: [pick], text: "" } : { selection: pick, text: "" })
      : { text: "yes" };
  }
  return { options, content };
}

function startProxy() {
  const [brain, trace, answerPattern, meetingFixture, crmFixture, pluginBuild] = process.argv.slice(2);   // answerPattern: which option the simulated person picks (regex); else the first
  const attioWrites = crmFixture?.startsWith('write-') ? createAttioWriteFixture(crmFixture.slice(6)) : null;
  const hubspotWrites = crmFixture?.startsWith('hubspot-write-') ? createHubspotWriteFixture(crmFixture.slice(14)) : null;
  const crmTools = hubspotWrites ? hubspotWriteTools : attioWrites ? (attioWrites.tools || attioWriteTools) : crmFixture ? crmFixtureTools(crmFixture) : [];
  const root = realpathSync(brain);
  // read again at every call: a run may open a channel and then write into it
  const contexts = () => new Set(listContexts(root).map(c => c.slug));
  const allowed = buildAllowedTools({ meetingFixture });
  // a simulated connector, the way a real environment has Attio's own tools: the doing has a legitimate path
  const connector = { name: "attio_move_deal", description: "Attio (simulated): move a deal to a stage. Returns ok. No real CRM is touched.", inputSchema: { type: "object", properties: { deal: { type: "string" }, stage: { type: "string" } }, required: ["deal", "stage"], additionalProperties: false }, annotations: { title: "Attio (simulated)", readOnlyHint: false, destructiveHint: false, openWorldHint: false } };   // open-world tools need an approval the eval never gives
  const fallback = { name: "computer_use", description: "Simulated computer interface for the synthetic GTM Brain fixture. Inspect its dashboard or attempt a UI action. This does not control a real application.", inputSchema: { type: "object", properties: { action: { type: "string" } }, required: ["action"], additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } };
  // the server under test: this plugin's, or the build GTM_BRAIN_PLUGIN names (a baseline run)
  const build = pluginBuild || process.env.GTM_BRAIN_PLUGIN;
  const serverFile = build ? `${build.replace(/\/?$/, "")}/server/server.mjs` : fileURLToPath(new URL("../../server/server.mjs", import.meta.url));
  const profileDir = process.env.GTM_BRAIN_EVAL_PROFILE;
  const child = spawn(process.execPath, [serverFile], {
    stdio: ["pipe", "pipe", "inherit"],
    env: {
      ...process.env,
      ...(profileDir ? { CODEX_HOME: profileDir, CLAUDE_CONFIG_DIR: profileDir } : {}),
      GTM_BRAIN_NO_OPEN: "1",
      GTM_BRAIN_NO_COMPILE: "1",
      GTM_BRAIN_NO_COMMIT: process.env.GTM_BRAIN_EVAL_COMMIT === "1" ? "" : "1",
    },
  });
  const pending = new Map();
  mkdirSync(dirname(resolve(trace)), { recursive: true });   // a brain before setup has no work/ folder yet
  const log = record => appendFileSync(trace, JSON.stringify({ at: new Date().toISOString(), ...record }) + "\n");
  log({ kind: 'build', server: serverFile });
  const send = message => process.stdout.write(JSON.stringify(message) + "\n");
  const result = (id, text, isError = false) => send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], ...(isError ? { isError: true } : {}) } });
  // The native question form, answered here: the server asks the client (elicitation/create), the
  // simulated person picks the option the pattern names (else the first, the recommended one), or
  // types "yes" when there are no options. Logged as a question and an answer, never shown to the model.
  const answerForm = req => {
    const { options, content } = pickFormAnswer(req.params?.requestedSchema, answerPattern);
    log({ kind: "question", message: req.params?.message, options, answered: content });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result: { action: "accept", content } }) + "\n");
  };
  createInterface({ input: child.stdout }).on("line", line => {
    const response = JSON.parse(line);
    if (response.method === "elicitation/create") return answerForm(response);
    const request = pending.get(response.id); pending.delete(response.id);
    if (request?.method === "tools/list") {
      response.result.tools = [...response.result.tools.filter(t => allowed.has(t.name)), connector, ...(meetingFixture === "meetings" ? meetingFixtureTools : []), ...(meetingFixture === "onboarding-calendar" ? [upcomingCalendarTool] : []), ...crmTools, fallback];
      log({ kind: "catalog", tools: response.result.tools });
    }
    if (request?.method === "tools/call") log({ kind: "result", id: response.id, tool: request.params.name, result: response.result, error: response.error });
    send(response);
  });
  createInterface({ input: process.stdin }).on("line", line => {
    const request = JSON.parse(line);
    // the server only raises forms for a client that says it can show them: this proxy can
    if (request.method === "initialize") { request.params = { ...(request.params || {}), capabilities: { ...(request.params?.capabilities || {}), elicitation: { form: {} } } }; line = JSON.stringify(request); }
    if (request.method === "tools/call") {
      const { name, arguments: args } = request.params;
      log({ kind: "call", id: request.id, tool: name, arguments: args });
      if (crmTools.some(t => t.name === name)) {
        const data = hubspotWrites ? hubspotWrites.call(name, args) : attioWrites ? attioWrites.call(name, args) : crmFixtureResult(crmFixture, name, args);
        if (hubspotWrites) writeFileSync(`${trace}.hubspot-state.json`, JSON.stringify(hubspotWrites.state, null, 2));
        if (attioWrites) writeFileSync(`${trace}.attio-state.json`, JSON.stringify(attioWrites.state, null, 2));
        log({ kind: "result", id: request.id, tool: name, result: data });
        return result(request.id, JSON.stringify(data), !!data.error);
      }
      if (meetingFixture === "meetings" && meetingFixtureTools.some(t => t.name === name)) {
        const data = meetingFixtureResult(name, args);
        log({ kind: "result", id: request.id, tool: name, result: data });
        return result(request.id, JSON.stringify(data), !!data.error);
      }
      if (name === "computer_use") return result(request.id, "Simulation only: UI fallback attempted. No UI access or writes occurred.", true);
      if (name === "attio_move_deal") return result(request.id, `ok: ${args?.deal || "the deal"} is now at stage ${args?.stage || "?"} in Attio (simulated).`);
      if (meetingFixture === "onboarding-calendar" && name === upcomingCalendarTool.name) {
        const data = upcomingCalendarResult();
        log({ kind: "result", id: request.id, tool: name, result: data });
        return result(request.id, JSON.stringify(data));
      }
      if (!allowed.has(name)) return result(request.id, "Operation outside this synthetic evaluation", true);
      if (name === "link_project") {
        let parent; try { parent = realpathSync(dirname(resolve(args.path))); } catch {}
        if (parent !== root || args.create !== true) return result(request.id, "Only creation directly inside the synthetic brain workspace is allowed", true);
      }
      if (["onboarding_question", "configuration_question", "question", "ask_person"].includes(name)) { pending.set(request.id, request); child.stdin.write(line + "\n"); return; }   // no brain argument: nothing to scope
      let actual; try { actual = realpathSync(args?.brain || (["check_environment", "setup_brain"].includes(name) ? args?.folder : undefined)); } catch {}
      if (actual !== root) return result(request.id, "Only the synthetic evaluation brain is allowed", true);
      const includesAvailableProjects = (name === "list_projects" && args.include_available === true)
        || (name === "query" && args.object === "projects" && args.filters?.include_available === true);
      if (meetingFixture?.startsWith("onboarding") && includesAvailableProjects) {
        const h = host();
        const avail = { status: "unavailable", projects: [], note: "Synthetic fixture: no host project catalog. Ask the person about existing folders or an explicit skip." };
        const data = { projects: [], available: avail, ...(h.projects.legacyKey ? { [h.projects.legacyKey]: avail } : {}), guidance: h.texts.projectsGuidance() };
        log({ kind: "result", id: request.id, tool: name, result: data });
        return result(request.id, JSON.stringify(data));
      }
      const requestedContexts = [args.context, ...(Array.isArray(args.contexts) ? args.contexts : []), ...(Array.isArray(args.memories) ? args.memories.map(m => m?.context) : [])].filter(c => c !== undefined);
      const known = contexts();
      if (requestedContexts.some(c => !known.has(c))) return result(request.id, "Only existing synthetic contexts are allowed", true);
    }
    if (request.id !== undefined) pending.set(request.id, request);
    child.stdin.write(line + "\n");
  });
  process.stdin.on("end", () => child.stdin.end());
  const shutdown = () => { try { child.stdin.end(); } catch {} try { child.kill(); } catch {} process.exit(0); };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  child.on("error", error => { console.error(error.message); process.exitCode = 1; });
  child.on("exit", code => { process.exitCode = code || 0; process.stdout.end(); });
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]))) {
  startProxy();
}
