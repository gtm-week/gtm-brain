import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import {
  normalizeToolName,
  parseCliArgs,
  stageClaudeSkillsPlugin,
  stageAgyEvalPlugin,
  checkAgyGlobalInterference,
  buildMcpEnv,
  buildTurnCommand,
  parseClaudeStreamJson,
  usedClaudeSkill,
  parseAgyStreamJson,
} from "./live/tool-routing.mjs";
import { ALLOWED_TOOLS, BASE_ALLOWED_TOOLS, buildAllowedTools, pickFormAnswer } from "./live/tool-routing-proxy.mjs";
import { skillCases } from "./live/skill-cases.mjs";

const P = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const routingScript = join(P, "test/live/tool-routing.mjs");
const proxyScript = join(P, "test/live/tool-routing-proxy.mjs");

test("normalizeToolName strips the gtm_brain_eval MCP prefix and preserves other names", () => {
  assert.equal(normalizeToolName("mcp__gtm_brain_eval__remember"), "remember");
  assert.equal(normalizeToolName("mcp__gtm_brain_eval__ask_person"), "ask_person");
  assert.equal(normalizeToolName("mcp__gtm_brain_eval__approve_change"), "approve_change");
  assert.equal(normalizeToolName("Skill"), "Skill");
  assert.equal(normalizeToolName("remember"), "remember");
});

test("parseClaudeStreamJson extracts normalized tool calls, Skill calls, and cached/uncached token usage", () => {
  const events = [
    JSON.stringify({
      type: "system",
      subtype: "init",
      session_id: "sess-123",
      mcp_servers: [{ name: "gtm_brain_eval", status: "connected", source: "dynamic" }],
      tools: ["Read", "Skill", "mcp__gtm_brain_eval__remember"],
    }),
    JSON.stringify({
      type: "assistant",
      message: {
        content: [
          { type: "tool_use", id: "skill-todo", name: "Skill", input: { skill: "gtm-brain:gtmb-todo", args: "" } },
          { type: "tool_use", name: "mcp__gtm_brain_eval__query", input: { object: "status" } },
          { type: "tool_use", name: "mcp__gtm_brain_eval__remember", input: { content: "Saved." } },
        ],
      },
    }),
    JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      session_id: "sess-123",
      num_turns: 2,
      result: "Castorama Q4 decision is waiting.",
      usage: {
        input_tokens: 120,
        cache_read_input_tokens: 300,
        cache_creation_input_tokens: 40,
        output_tokens: 55,
      },
    }),
  ].join("\n");

  const parsed = parseClaudeStreamJson(events);
  assert.equal(parsed.isError, false);
  assert.equal(parsed.mcpError, "");
  assert.equal(parsed.error, "");
  assert.equal(parsed.sessionId, "sess-123");
  assert.equal(parsed.final, "Castorama Q4 decision is waiting.");
  assert.deepEqual(parsed.tokens, { input: 460, cached: 300, output: 55 });
  assert.deepEqual(parsed.toolUses.map(t => t.tool), ["Skill", "query", "remember"]);
  assert.deepEqual(parsed.skillCalls, [{ skill: "gtm-brain:gtmb-todo", args: "" }]);
  assert.equal(usedClaudeSkill(parsed, "gtmb-todo"), false, "an invocation alone is insufficient");
  const withResult = (id, is_error) => parseClaudeStreamJson(events + "\n" + JSON.stringify({
    type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error, content: "Skill result" }] },
  }));
  assert.equal(usedClaudeSkill(withResult("other", false), "gtmb-todo"), false);
  assert.equal(usedClaudeSkill(withResult("skill-todo", true), "gtmb-todo"), false);
  assert.equal(usedClaudeSkill(withResult("skill-todo", false), "gtmb-offer"), false);
  assert.equal(usedClaudeSkill(withResult("skill-todo", false), "gtmb-todo"), true);
});

test("parseClaudeStreamJson fails on MCP init errors, missing proxy server, duplicate gtm_brain server, or quota errors", () => {
  const mkInit = mcp_servers => JSON.stringify({ type: "system", subtype: "init", mcp_servers });
  const okResult = JSON.stringify({ type: "result", is_error: false, result: "ok", usage: { input_tokens: 1, output_tokens: 1 } });

  const failedSrv = parseClaudeStreamJson([mkInit([{ name: "gtm_brain_eval", status: "failed" }]), okResult].join("\n"));
  assert.equal(failedSrv.isError, true);
  assert.match(failedSrv.mcpError, /status: failed/);

  const missingSrv = parseClaudeStreamJson([mkInit([]), okResult].join("\n"));
  assert.equal(missingSrv.isError, true);
  assert.match(missingSrv.mcpError, /gtm_brain_eval missing/);

  const dupSrv = parseClaudeStreamJson([
    mkInit([{ name: "gtm_brain_eval", status: "connected" }, { name: "plugin:gtm-brain:gtm_brain", status: "connected" }]),
    okResult,
  ].join("\n"));
  assert.equal(dupSrv.isError, true);
  assert.match(dupSrv.mcpError, /unproxied GTM Brain MCP server/);

  const unproxiedCall = parseClaudeStreamJson([
    mkInit([{ name: "gtm_brain_eval", status: "connected" }]),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__plugin_gtm-brain_gtm_brain__query", input: {} }] } }),
    okResult,
  ].join("\n"));
  assert.equal(unproxiedCall.isError, true);
  assert.match(unproxiedCall.mcpError, /unproxied GTM Brain tools called/);

  const missingInit = parseClaudeStreamJson(okResult);
  assert.equal(missingInit.isError, true);
  assert.match(missingInit.mcpError, /missing init/);

  const limitErr = parseClaudeStreamJson([
    mkInit([{ name: "gtm_brain_eval", status: "connected" }]),
    JSON.stringify({ type: "result", is_error: true, api_error: "usage_limit_reached", result: "You've hit your weekly limit" }),
  ].join("\n"));
  assert.equal(limitErr.isError, true);
  assert.equal(limitErr.final, "");
  assert.match(limitErr.error, /weekly limit/);
});

test("stageClaudeSkillsPlugin strips mcpServers/hooks while exposing all shipped gtmb-* skills", t => {
  const dir = mkdtempSync(join(tmpdir(), "gtm-stage-skills-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  stageClaudeSkillsPlugin(P, dir);
  const manifest = JSON.parse(readFileSync(join(dir, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(manifest.name, "gtm-brain");
  assert.equal(manifest.mcpServers, undefined);
  assert.equal(manifest.hooks, undefined);
  assert.ok(existsSync(join(dir, "skills", "gtmb-todo", "SKILL.md")));
  assert.ok(existsSync(join(dir, "skills", "gtmb-offer", "SKILL.md")));
});

test("tool-routing.mjs --dry-run prints exact Claude and Codex plans cleanly without touching model APIs", () => {
  const claudeOut = execFileSync(process.execPath, [routingScript, "skills", "--agent", "claude", "--dry-run"], {
    encoding: "utf8",
    env: { ...process.env, GTM_BRAIN_EVAL_MODEL: "gpt-5.6-luna" },
  }).trim();
  const claudeLines = claudeOut.split("\n");
  assert.equal(claudeLines.length, skillCases.length);
  for (const line of claudeLines) {
    assert.match(line, /claude -p --strict-mcp-config --mcp-config '/);
    assert.match(line, /gtm_brain_eval/);
    assert.match(line, /GTM_BRAIN_HOST=claude/);
    assert.match(line, /GTM_BRAIN_NO_WATCH=1/);
    assert.match(line, /--permission-mode dontAsk/);
    assert.match(line, /--allowedTools 'mcp__gtm_brain_eval__\*[^']*'/);
    assert.match(line, /--disallowedTools 'mcp__plugin_gtm-brain_gtm_brain__\*[^']*Edit[^']*Write[^']*Bash/);
    assert.doesNotMatch(line, /--model\b|gpt-5\.6-luna|--bare|--dangerously-skip-permissions/);
    const m = line.match(/--mcp-config '(\{.*\})' --output-format/);
    assert.ok(m, "contains valid JSON --mcp-config");
    const cfg = JSON.parse(m[1]);
    assert.deepEqual(Object.keys(cfg.mcpServers), ["gtm_brain_eval"]);
    assert.equal(cfg.mcpServers.gtm_brain_eval.env.GTM_BRAIN_HOST, "claude");
    assert.equal(cfg.mcpServers.gtm_brain_eval.env.GTM_BRAIN_NO_WATCH, "1");
  }

  const defaultOut = execFileSync(process.execPath, [routingScript, "skills", "--dry-run"], { encoding: "utf8" }).trim();
  const codexOut = execFileSync(process.execPath, [routingScript, "skills", "--agent", "codex", "--dry-run"], { encoding: "utf8" }).trim();
  const norm = s => s.replace(/gtm-routing-plan-[A-Za-z0-9]+/g, "gtm-routing-plan-FIXTURE");
  assert.equal(defaultOut.split("\n").length, skillCases.length);
  assert.equal(norm(defaultOut), norm(codexOut));
  assert.match(codexOut, /codex exec --ignore-user-config --ephemeral --json --sandbox read-only/);
  assert.match(codexOut, /-m gpt-5\.6-luna/);
  assert.doesNotMatch(codexOut, /GTM_BRAIN_HOST/);

  assert.deepEqual(parseCliArgs(["skills", "--agent", "claude", "--dry-run"]), { agent: "claude", dryRun: true, wanted: ["skills"] });
  assert.deepEqual(parseCliArgs(["skills", "--agent", "agy", "--dry-run"]), { agent: "agy", dryRun: true, wanted: ["skills"] });
  assert.deepEqual(parseCliArgs(["skill-todo"]), { agent: "codex", dryRun: false, wanted: ["skill-todo"] });
  assert.throws(() => parseCliArgs(["--agent", "other"]), /must be codex, claude, or agy/);
  const claudeEnv = buildMcpEnv({ agent: "claude", fixtureProfile: "/tmp/p", isCompile: true });
  assert.equal(claudeEnv.GTM_BRAIN_HOST, "claude");
  assert.equal(claudeEnv.GTM_BRAIN_RUN, "eval");
  const claudeTurn = buildTurnCommand({ agent: "claude", cwd: "/tmp/b", proxyArgs: ["x"], mcpEnv: claudeEnv, skillsPluginDir: "/tmp/s" });
  assert.equal(claudeTurn.cmd, "claude");
  assert.ok(!claudeTurn.args.includes("--model"));
});

test("AGY-2 AC4: agy --dry-run, call_mcp_tool/<plugin>_<server> normalization, parent workspace staging cleanliness, and interference guard", t => {
  assert.equal(normalizeToolName("eval-proxy_gtm_brain_eval_remember"), "remember");
  assert.equal(normalizeToolName("gtm_brain_eval_query"), "query");
  assert.equal(normalizeToolName("call_mcp_tool", { ServerName: "eval-proxy_gtm_brain_eval", ToolName: "load_context", Arguments: "{}" }), "load_context");
  assert.equal(normalizeToolName("call_mcp_tool", { Arguments: JSON.stringify({ ToolName: "compile_facts" }) }), "compile_facts");

  const agyOut = execFileSync(process.execPath, [routingScript, "skills", "--agent", "agy", "--dry-run"], { encoding: "utf8" }).trim();
  const agyLines = agyOut.split("\n");
  assert.equal(agyLines.length, skillCases.length);
  for (const line of agyLines) {
    assert.match(line, /agy -p '' --sandbox --mode auto --input-format stream-json --output-format stream-json/);
    assert.ok(line.includes('mcp(eval-proxy_gtm_brain_eval/*)'));
    assert.match(line, /GTM_BRAIN_HOST=agy/);
    assert.match(line, /GTM_BRAIN_NO_WATCH=1/);
    assert.match(line, /\.agents\/plugins\/eval-proxy/);
  }

  const agyEvents = [
    JSON.stringify({ event: "init", conversation_id: "agy-conv-1" }),
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      content: "Calling tools.",
      tool_calls: [
        { name: "eval-proxy_gtm_brain_eval_query", args: { object: "status" } },
        { name: "call_mcp_tool", args: { ServerName: "eval-proxy_gtm_brain_eval", Arguments: JSON.stringify({ ToolName: "remember" }) } },
      ],
    }),
    JSON.stringify({ event: "result", status: "SUCCESS", conversation_id: "agy-conv-1", response: "Saved.", usage: { input_tokens: 100, cache_read_tokens: 25, output_tokens: 12 } }),
  ].join("\n");
  const parsed = parseAgyStreamJson(agyEvents);
  assert.equal(parsed.isError, false);
  assert.equal(parsed.sessionId, "agy-conv-1");
  assert.equal(parsed.final, "Saved.");
  assert.deepEqual(parsed.tokens, { input: 100, cached: 25, output: 12 });
  assert.deepEqual(parsed.toolUses.map(x => x.tool), ["query", "remember"]);

  const unproxiedAgy = parseAgyStreamJson(JSON.stringify({
    type: "PLANNER_RESPONSE",
    tool_calls: [{ name: "gtm-brain_gtm_brain_query", args: {} }],
  }));
  assert.equal(unproxiedAgy.isError, true);
  assert.match(unproxiedAgy.mcpError, /unproxied GTM Brain tools called/);

  const started = name => JSON.stringify({ event: "step_update", step_update: {
    step_type: "tool", state: "ACTIVE", tool_name: name, tool_info: { parameters: { object: "status" } },
  } });
  assert.equal(parseAgyStreamJson(started("mcp_eval-proxy_gtm_brain_eval_query")).toolUses[0].tool, "query");
  assert.equal(parseAgyStreamJson(started("mcp_gtm-brain_gtm_brain_query")).isError, true);
  const denied = parseAgyStreamJson(JSON.stringify({ event: "result", result: {
    status: "SUCCESS", response: "", denied_actions: [{ action: "mcp", display_name: "Query" }],
  } }));
  assert.match(denied.error, /permission denial: Query/);

  // Parent workspace staging keeps brain and project clean
  const outer = mkdtempSync(join(tmpdir(), "gtm-agy-stage-"));
  t.after(() => rmSync(outer, { recursive: true, force: true }));
  const brainDir = join(outer, "brain"), projectDir = join(outer, "project");
  mkdirSync(brainDir); mkdirSync(projectDir);
  const staged = stageAgyEvalPlugin(P, outer, { proxyArgs: ["proxy.mjs"], mcpEnv: buildMcpEnv({ agent: "agy", fixtureProfile: outer }) });
  assert.ok(existsSync(join(staged, ".antigravity-plugin", "plugin.json")));
  const { gtm_brain_eval: server } = JSON.parse(readFileSync(join(staged, "mcp_config.json"), "utf8")).mcpServers;
  assert.equal(server.env.ANTIGRAVITY_APP_DATA_DIR, outer);
  assert.equal(server.env.ANTIGRAVITY_CONFIG_DIR, outer);
  const productionServer = JSON.parse(readFileSync(join(P, "mcp_config.json"), "utf8")).mcpServers.gtm_brain;
  assert.deepEqual(server.tools, productionServer.tools, "the evaluation stages the same eager tools as production");
  assert.ok(existsSync(join(staged, "skills", "gtmb-todo", "SKILL.md")));
  assert.equal(existsSync(join(staged, "skills", "gtm-brain-add-file")), false);
  assert.equal(existsSync(join(brainDir, ".agents")), false);
  assert.equal(existsSync(join(projectDir, ".agents")), false);

  // Global interference guard: fails fast on enabled global gtm-brain plugin OR standalone gtm_brain in mcp_config.json
  const cfgClean = join(outer, "cfg-clean"); mkdirSync(cfgClean);
  assert.doesNotThrow(() => checkAgyGlobalInterference({ ANTIGRAVITY_CONFIG_DIR: cfgClean }));

  const cfgPlugin = join(outer, "cfg-plugin");
  mkdirSync(join(cfgPlugin, "plugins", "gtm-brain"), { recursive: true });
  assert.throws(() => checkAgyGlobalInterference({ ANTIGRAVITY_CONFIG_DIR: cfgPlugin }), /agy plugin disable gtm-brain/);
  writeFileSync(join(cfgPlugin, "config.json"), JSON.stringify({ plugins: { "gtm-brain": { enabled: false } } }));
  assert.doesNotThrow(() => checkAgyGlobalInterference({ ANTIGRAVITY_CONFIG_DIR: cfgPlugin }));

  const cfgMcp = join(outer, "cfg-mcp"); mkdirSync(cfgMcp);
  writeFileSync(join(cfgMcp, "mcp_config.json"), JSON.stringify({ mcpServers: { gtm_brain: { command: "node", args: ["/x/server.mjs"] } } }));
  assert.throws(() => checkAgyGlobalInterference({ ANTIGRAVITY_CONFIG_DIR: cfgMcp }), /agy mcp disable gtm_brain/);
  writeFileSync(join(cfgMcp, "mcp_config.json"), JSON.stringify({ mcpServers: { gtm_brain: { disabled: true, command: "node", args: ["/x/server.mjs"] } } }));
  assert.doesNotThrow(() => checkAgyGlobalInterference({ ANTIGRAVITY_CONFIG_DIR: cfgMcp }));
});

test("tool-routing-proxy.mjs allows modernized tools, answers ask_person schemas, and serves host-aware list_projects", async t => {
  for (const name of ["ask_person", "approve_change", "setup_brain", "workflow", "check_tools", "mark_tool", "remember", "query"]) {
    assert.ok(ALLOWED_TOOLS.has(name), `missing ${name} in proxy ALLOWED_TOOLS`);
  }
  assert.equal(BASE_ALLOWED_TOOLS.has("setup_brain"), false);
  assert.equal(buildAllowedTools({ meetingFixture: "onboarding" }).has("setup_brain"), true);

  assert.deepEqual(pickFormAnswer({
    properties: { choice: { type: "string", enum: ["Create", "Cancel"] }, your_answer: { type: "string" } },
  }, "^Cancel$"), { options: ["Create", "Cancel"], content: { choice: "Cancel", your_answer: "" } });

  assert.deepEqual(pickFormAnswer({
    properties: { answer: { type: "string" } },
  }, ""), { options: [], content: { answer: "yes" } });

  assert.deepEqual(pickFormAnswer({
    properties: { selection: { type: "string", enum: ["Save it as a draft", "Edit"] }, text: { type: "string" } },
  }, "^Save"), { options: ["Save it as a draft", "Edit"], content: { selection: "Save it as a draft", text: "" } });

  const outer = mkdtempSync(join(tmpdir(), "gtm-proxy-test-"));
  t.after(() => rmSync(outer, { recursive: true, force: true }));
  const brain = join(outer, "brain"), profile = join(outer, "profile"), trace = join(outer, "trace.jsonl");
  mkdirSync(brain); mkdirSync(profile);
  execFileSync("git", ["init", "-q", brain]);
  execFileSync("bash", [join(P, "scripts/gtm-brain-setup/setup.sh"), "--company", "Proxy Test", "--one-liner", "Test", "--owner", "Marta Nowak <marta@example.test>"], {
    cwd: brain, stdio: "ignore", env: { ...process.env, CODEX_HOME: profile, GTM_BRAIN_NO_COMMIT: "1" },
  });

  const child = spawn(process.execPath, [proxyScript, brain, trace, "^Yes", "onboarding", "", P], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, GTM_BRAIN_EVAL_PROFILE: profile, GTM_BRAIN_HOST: "claude", GTM_BRAIN_NO_WATCH: "1", GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_NO_SESSION_MAINTENANCE: "1" },
  });
  const rl = createInterface({ input: child.stdout });
  t.after(async () => {
    rl.close();
    child.stdin.end();
    child.kill();
    await Promise.race([once(child, "exit"), new Promise(r => setTimeout(r, 1000))]);
  });
  const pending = new Map();
  let seq = 0;
  rl.on("line", line => {
    const msg = JSON.parse(line);
    const res = pending.get(msg.id);
    if (res) { pending.delete(msg.id); res(msg); }
  });
  const rpc = (method, params = {}) => new Promise(res => {
    const id = ++seq;
    pending.set(id, res);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });

  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {} });
  const toolsRes = await rpc("tools/list");
  const names = new Set(toolsRes.result.tools.map(x => x.name));
  for (const required of ["ask_person", "approve_change", "setup_brain", "workflow", "check_tools", "mark_tool"]) {
    assert.ok(names.has(required), `proxy tools/list includes ${required}`);
  }

  const alias = join(outer, "brain-alias");
  symlinkSync(brain, alias, "dir");
  assert.ok(names.has("query"));
  assert.ok(!names.has("list_projects"), "the project view is advertised through query");
  const projRes = await rpc("tools/call", {
    name: "query", arguments: { brain: alias, object: "projects", filters: { include_available: true } },
  });
  const projPayload = JSON.parse(projRes.result.content[0].text);
  assert.equal(projPayload.codex, undefined);
  assert.equal(projPayload.available.status, "unavailable");
  assert.match(projPayload.available.note, /Synthetic fixture/);
  assert.match(projPayload.guidance, /Claude Code/);

  const blockedRes = await rpc("tools/call", { name: "share_brain", arguments: { brain } });
  assert.equal(blockedRes.result.isError, true);
  assert.match(blockedRes.result.content[0].text, /outside this synthetic evaluation/);

  const askRes = await rpc("tools/call", {
    name: "ask_person",
    arguments: { question: "Proceed with test?", choices: ["Yes, proceed", "No, skip"] },
  });
  assert.ok(!askRes.result.isError, askRes.result.content[0].text);
  assert.match(askRes.result.content[0].text, /Yes, proceed/);
});
