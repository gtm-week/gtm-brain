// This file plays the plugin from before layout 4 (GTM_BRAIN_TEST_LAYOUT=3: about-us/, config/, brain/ and work/). Layout 4
// (configuration/, entities/, memories/) is covered by layout-four.test.mjs and the files that run on both layouts.
process.env.GTM_BRAIN_TEST_LAYOUT = "3";
process.env.GTM_BRAIN_NO_WATCH = "1";
process.env.GTM_BRAIN_NO_COMPILE = "1"; // Model runs are opt-in through test doubles.
process.env.GTM_BRAIN_NO_SESSION_MAINTENANCE = "1";
// GTM Brain in Claude Code (0.30): the same plugin folder, told apart by GTM_BRAIN_HOST=claude in the
// generated Claude declarations. Session-start input reuses the shapes Claude Code 2.1.303 sent its hooks
// (fixtures/claude-hook-payloads.json, recorded with claude -p --plugin-dir on 2026-10-19).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync, spawn, execFile } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, appendFileSync, rmSync, statSync, lstatSync, readlinkSync, realpathSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { hostId, host } from "../lib/host.mjs";
import { workDir } from "../lib/brain-paths.mjs";
import { verifyRuntime } from "../lib/plugin-runtime.mjs";
import { readSkillFrontmatter } from "../lib/user-skills.mjs";
import * as lib from "../lib/brain.mjs";
import { trackBrain } from "./helpers/dash-cleanup.mjs";

const P = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const repo = new URL("../../../", import.meta.url).pathname;
const fixtures = JSON.parse(readFileSync(join(P, "test/fixtures/claude-hook-payloads.json"), "utf8"));
process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "gtm-brain-test-profile-"));
const brain = () => {
  const root = trackBrain(mkdtempSync(join(tmpdir(), "gtm-brain-claude-")), P);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Claude Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>"], { cwd: root, stdio: "ignore", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });
  return root;
};
const claude = { GTM_BRAIN_HOST: "claude" };
// A recorded payload, aimed at a brain, with its tool input replaced.
const payload = (key, cwd, toolInput, extra = {}) => {
  const p = JSON.parse(JSON.stringify(fixtures[key]).replaceAll("{{cwd}}", cwd).replaceAll("{{home}}", "/Users/x").replaceAll("{{plugin}}", P));
  return JSON.stringify({ ...p, ...(toolInput ? { tool_input: toolInput } : {}), ...extra });
};

test("the host is GTM_BRAIN_HOST, Codex when unset, and nothing else", () => {
  assert.equal(hostId({}), "codex");
  assert.equal(hostId(claude), "claude");
  assert.throws(() => hostId({ GTM_BRAIN_HOST: "cursor" }), /codex or claude or agy/);
});

test("Claude declarations are generated from the Codex ones and name only scripts that exist", () => {
  const codex = JSON.parse(readFileSync(join(P, ".codex-plugin/plugin.json"), "utf8"));
  const manifest = JSON.parse(readFileSync(join(P, ".claude-plugin/plugin.json"), "utf8"));
  const market = JSON.parse(readFileSync(join(repo, ".claude-plugin/marketplace.json"), "utf8"));
  assert.equal(manifest.version, codex.version); assert.equal(market.plugins[0].version, undefined, "plugin.json alone holds the version");
  assert.equal(manifest.displayName, codex.interface.displayName); assert.equal(market.plugins[0].displayName, codex.interface.displayName);
  assert.equal(market.plugins[0].source, "./plugins/gtm-brain");
  assert.equal(manifest.mcpServers.gtm_brain.env.GTM_BRAIN_HOST, "claude");
  assert.equal(manifest.hooks, undefined, "no hooks on Claude Code either"); assert.equal(codex.hooks, undefined);
});

test("a memory saved in a Claude chat names that session as its source; via stays codex for older teammates", () => {
  const root = brain();
  const hook = spawnSync("bash", [`${P}/session/session-start.sh`], { cwd: root, encoding: "utf8", input: payload("SessionStart", root), env: { ...process.env, ...claude, PLUGIN_ROOT: P, GTM_BRAIN_NO_VERSION_CHECK: "1" } });
  assert.equal(hook.status, 0, hook.stderr);
  assert.equal(lib.readSession(root).host, "claude");
  execFileSync(process.execPath, [`${P}/scripts/gtm-brain-remember/remember.mjs`, ".", "--by", "ann-lee", "--context", "company", "--content", "Acme wants SSO before signing"], { cwd: root, env: { ...process.env, ...claude, GTM_BRAIN_NO_COMMIT: "1" } });
  const m = lib.readMemories(root, "company").at(-1);
  assert.deepEqual(m.source, [{ kind: "claude", ref: fixtures.SessionStart.session_id }]);
  assert.equal(m.via, "codex");
  assert.deepEqual(lib.validateMemory(m), [], "a 0.29 validator accepts the record");
});

test("setup writes CLAUDE.md importing AGENTS.md; upgrade adds it to an older brain and keeps the person's lines", () => {
  const root = brain();
  assert.match(readFileSync(join(root, "CLAUDE.md"), "utf8"), /^@AGENTS\.md$/m);
  assert.ok(host(claude).rulebookLoaded(root));
  writeFileSync(join(root, "CLAUDE.md"), "# Mine\nShort answers.\n");
  assert.ok(!host(claude).rulebookLoaded(root));
  const up = spawnSync("bash", [`${P}/scripts/gtm-brain-upgrade/upgrade.sh`, root], { cwd: root, encoding: "utf8", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });
  assert.equal(up.status, 0, up.stderr); assert.match(up.stdout, /updated CLAUDE\.md/);
  const text = readFileSync(join(root, "CLAUDE.md"), "utf8");
  assert.match(text, /^# Mine\nShort answers\.\n/); assert.ok(host(claude).rulebookLoaded(root));
  assert.equal(lib.ensureRulebookShim(root), false, "a second run changes nothing");
});

test("Claude session start: Claude words, no Codex pane or threads, and no summary promised on either host (written on demand since 0.35.0)", () => {
  const root = brain();
  lib.appendMemory(root, "company", { authors: ["ann-lee"], content: "Acme signed.", kind: "decision" });
  lib.writeLoaded(root, ["company"]);
  const bin = mkdtempSync(join(tmpdir(), "gtm-brain-nocodex-")); // node and git only: no codex on PATH
  for (const cmd of ["node", "git"]) writeFileSync(join(bin, cmd), `#!/bin/sh\nexec "${execFileSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" }).trim()}" "$@"\n`, { mode: 0o755 });
  const run = env => spawnSync("/bin/bash", [`${P}/session/session-start.sh`], { cwd: root, encoding: "utf8", input: payload("SessionStart", root), env: { ...process.env, PLUGIN_ROOT: P, GTM_BRAIN_NO_VERSION_CHECK: "1", PATH: `${bin}:/usr/bin:/bin`, ...env } }).stdout;
  const out = run(claude);
  assert.doesNotMatch(out, /Codex pane|open_in_codex|codex:\/\/|in this Codex/);
  assert.match(out, /claude --resume/);
  assert.match(out, /Files under \.codex belong to Codex and are off limits/); assert.doesNotMatch(out, /Files under \.claude/);
  assert.doesNotMatch(out, /updated by a separate run shortly|not compiled on this machine/); assert.match(out, /written when this context is loaded in full/);
  const codex = run({});
  assert.match(codex, /Files under \.claude belong to Claude and are off limits/);
  assert.match(codex, /codex:\/\/threads/, "Codex says what it always said"); assert.doesNotMatch(codex, /updated by a separate run shortly/);
  rmSync(bin, { recursive: true, force: true });
});

test("only lib/host.mjs knows which host it is", () => {
  const files = execFileSync("git", ["-C", repo, "ls-files", "--cached", "--others", "--exclude-standard", "plugins/gtm-brain"], { encoding: "utf8" }).split("\n")
    .filter(f => /\.(mjs|js|sh)$/.test(f) && !f.includes("/test/") && !f.includes("/vendor/") && !f.endsWith("lib/host.mjs"));
  for (const f of files) {
    const text = readFileSync(join(repo, f), "utf8");
    assert.doesNotMatch(text, /GTM_BRAIN_HOST|hostId\(\)\s*===|\.id\s*===\s*"(codex|claude|agy)"/, `${f} branches on the host; ask lib/host.mjs instead`);
  }
});

// A fake `claude plugin`: the marketplace is a folder whose plugins/gtm-brain is this checkout, the install a JSON file.
function fakeClaude(t, state) {
  const dir = mkdtempSync(join(tmpdir(), "gtm-brain-fake-claude-")), market = join(dir, "market");
  t.after(() => { try { rmSync(dir, { recursive: true, force: true }); } catch {} });
  mkdirSync(join(market, "plugins"), { recursive: true }); execFileSync("ln", ["-s", P, join(market, "plugins", "gtm-brain")]);
  writeFileSync(join(dir, "state.json"), JSON.stringify(state)); writeFileSync(join(dir, "calls"), "");
  writeFileSync(join(dir, "claude"), `#!/usr/bin/env node
const fs = require("fs"), d = ${JSON.stringify(dir)}, a = process.argv.slice(2), s = JSON.parse(fs.readFileSync(d + "/state.json", "utf8"));
fs.appendFileSync(d + "/calls", a.join(" ") + "\\n");
const v = JSON.parse(fs.readFileSync(${JSON.stringify(join(P, ".codex-plugin/plugin.json"))}, "utf8")).version;
if (a.join(" ") === "plugin list --json") console.log(JSON.stringify(s.version ? [{ id: "gtm-brain@gtm-brain", version: s.version, scope: "user", enabled: s.enabled, installPath: ${JSON.stringify(P)} }] : []));
else if (a.join(" ") === "plugin marketplace list --json") console.log(JSON.stringify([{ name: "gtm-brain", source: "directory", path: ${JSON.stringify(market)}, installLocation: ${JSON.stringify(market)} }]));
else if (a[1] === "update" || a[1] === "install") fs.writeFileSync(d + "/state.json", JSON.stringify({ ...s, version: v }));
else if (a.join(" ") !== "plugin marketplace update gtm-brain") process.exit(2);
`, { mode: 0o755 });
  const run = (script, ...args) => spawnSync(process.execPath, [join(P, "scripts/gtm-brain-update-plugin", script), ...args], { cwd: dir, encoding: "utf8",
    env: { ...process.env, ...claude, PATH: `${dir}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: dir } });
  return { dir, run, calls: () => readFileSync(join(dir, "calls"), "utf8").trim().split("\n") };
}

test("Claude Code: update_plugin runs the Claude updater, which refreshes through claude plugin and says /reload-plugins", t => {
  assert.equal(host(claude).plugin.updateScript, "update-claude.mjs"); assert.equal(host({}).plugin.updateScript, "update.mjs");
  const f = fakeClaude(t, { version: "0.29.0", enabled: true });
  const r = f.run("update-claude.mjs", "--update");
  assert.equal(r.status, 0, r.stderr);
  const v = JSON.parse(readFileSync(join(P, ".codex-plugin/plugin.json"), "utf8")).version;
  assert.match(r.stdout, new RegExp(`GTM Brain refreshed: 0\\.29\\.0 -> ${v.replaceAll(".", "\\.")}`));
  assert.match(r.stdout, /Connector: GTM Brain .* starts and lists \d+ tools/);
  assert.match(r.stdout, /\/reload-plugins/); assert.doesNotMatch(r.stdout, /Codex/);
  assert.deepEqual(f.calls().filter(c => !c.endsWith("--json")), ["plugin marketplace update gtm-brain", "plugin update gtm-brain@gtm-brain --scope user"]);
});

test("Claude Code: a disabled plugin is not updated, and says where to enable it", t => {
  const f = fakeClaude(t, { version: "0.29.0", enabled: false });
  const r = f.run("update-claude.mjs", "--update");
  assert.equal(r.status, 1); assert.match(r.stderr, /disabled\. Enable it in Claude Code \(\/plugin\)/);
  assert.ok(!f.calls().some(c => c.startsWith("plugin update")), "nothing installed");
});

test("Claude Code: the version check reads claude plugin, and the offer says /reload-plugins", t => {
  const f = fakeClaude(t, { version: "0.29.0", enabled: true });
  const r = f.run("check-version.mjs", f.dir);
  assert.match(r.stdout, /is available \(installed 0\.29\.0\); say: update GTM Brain/);
  assert.match(host(claude).texts.updateOffer("0.29.0", "0.30.3"), /run \/reload-plugins or start a new session/);
  assert.match(host({}).texts.updateOffer("0.29.0", "0.30.3"), /quit and reopen Codex/, "Codex says what it always said");
});

const hasClaudeCli = spawnSync("claude", ["--version"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"] }).status === 0;

test("AC1: all shipped gtmb-* skills have matching frontmatter, no skills key in Claude manifest, and claude plugin validate succeeds", () => {
  const manifest = JSON.parse(readFileSync(join(P, ".claude-plugin/plugin.json"), "utf8"));
  assert.equal(manifest.skills, undefined);
  const dirs = readdirSync(join(P, "skills")).filter(d => d.startsWith("gtmb-") && statSync(join(P, "skills", d)).isDirectory()).sort();
  assert.ok(dirs.length >= 30, `expected >= 30 shipped skills, got ${dirs.length}`);
  for (const d of dirs) {
    const file = join(P, "skills", d, "SKILL.md");
    assert.ok(existsSync(file), `missing SKILL.md for ${d}`);
    const { fm } = readSkillFrontmatter(readFileSync(file, "utf8"));
    assert.equal(fm.name, d, `frontmatter name mismatch in ${d}`);
    assert.ok(String(fm.description || "").trim().length > 0, `empty description in ${d}`);
  }
  if (hasClaudeCli) {
    const v = spawnSync("claude", ["plugin", "validate", "plugins/gtm-brain"], { cwd: repo, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] });
    assert.equal(v.status, 0, v.stderr + v.stdout);
    const out = v.stdout + v.stderr;
    let names = [...out.matchAll(/gtm-brain:(gtmb-[a-z0-9-]+)/g)].map(match => match[1]);
    if (!names.length) {
      // Recent Claude releases report the manifest result and component inventory separately.
      const inventory = spawnSync("claude", ["--plugin-dir", P, "plugin", "details", "gtm-brain"], { cwd: repo, encoding: "utf8", timeout: 30000 });
      assert.equal(inventory.status, 0, inventory.stderr);
      const skills = inventory.stdout.match(/^\s*Skills \(\d+\) +(.+)$/m);
      assert.ok(skills, "Claude must list the skills in the plugin under test");
      names = skills[1].trim().split(/,\s*/);
    }
    assert.deepEqual([...new Set(names)].sort(), dirs);
  }
});

test("AC2: host.mjs text skillCommand and start-middle/server opening lines emit Claude skill prefix without truncation", async t => {
  const runText = extraEnv => execFileSync(process.execPath, [join(P, "lib/host.mjs"), "text", "skillCommand"], { encoding: "utf8", env: { ...process.env, ...extraEnv } }).trim();
  const codexCmd = runText({ GTM_BRAIN_HOST: "" });
  const claudeCmd = runText(claude);
  assert.match(codexCmd, /\/gtmb-/);
  assert.doesNotMatch(codexCmd, /gtm-brain:/);
  assert.match(claudeCmd, /\/gtm-brain:gtmb-/);

  const root = brain();
  // Push/sync notices totaling ~2420 chars in two lines saturate READ_OPENING (2500) BEFORE skillStartLine so READ_KEEPS is proved essential.
  const work = workDir(root);
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, "push.json"), JSON.stringify({ ok: false, remote: "origin", error: "x".repeat(1200) }));
  writeFileSync(join(work, "teammates.json"), JSON.stringify({ status: "conflict", files: Array.from({ length: 30 }, (_, i) => `f-${i}-${"y".repeat(15)}.md`) }));
  const server = spawn(process.execPath, [join(P, "server/server.mjs")], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, ...claude, GTM_BRAIN_NO_OPEN: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NO_VERSION_CHECK: "1", GTM_BRAIN_NO_WATCH: "1" },
  });
  t.after(() => server.kill());
  const pending = new Map(); let seq = 0;
  createInterface({ input: server.stdout }).on("line", line => { const m = JSON.parse(line); const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m); } });
  const rpc = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {} });
  const call = await rpc("tools/call", { name: "query", arguments: { brain: root, object: "memories", search: "anything" } });
  const opening = call.result.content.slice(1).map(c => c.text).join("\n");
  assert.match(opening, /The rest of the opening lines come with this chat's first save/, "READ_OPENING truncation engaged");
  assert.match(opening, /\/gtm-brain:gtmb-/, "skillStartLine survives READ_OPENING truncation on read-only first call");
});

test("AC3: MCP descriptions, list_brains and verifyRuntime respect the active host and keep Codex baseline", async t => {
  const emptyHome = mkdtempSync(join(tmpdir(), "gtm-claude-empty-home-"));
  const root = brain();
  t.after(() => { try { rmSync(emptyHome, { recursive: true, force: true }); } catch {} });
  const queryServer = async extraEnv => {
    const server = spawn(process.execPath, [join(P, "server/server.mjs")], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, CODEX_HOME: emptyHome, GTM_BRAIN_NO_OPEN: "1", GTM_BRAIN_NO_SESSION_START: "1", GTM_BRAIN_TOOLSET: "full", ...extraEnv },
    });
    const pending = new Map(); let seq = 0;
    createInterface({ input: server.stdout }).on("line", line => { const m = JSON.parse(line); const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m); } });
    const rpc = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
    try {
      await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {} });
      const list = (await rpc("tools/list")).result.tools;
      const brainsRes = (await rpc("tools/call", { name: "describe_object", arguments: { brain: root, name: "brains" } })).result;
      const projectsRes = (await rpc("tools/call", { name: "describe_object", arguments: { brain: root, name: "projects" } })).result;
      assert.ok(!brainsRes?.isError, brainsRes?.content?.[0]?.text);
      assert.ok(!projectsRes?.isError, projectsRes?.content?.[0]?.text);
      const brainsDesc = brainsRes?.content?.[0]?.text || "";
      const projectsDesc = projectsRes?.content?.[0]?.text || "";
      const emptyBrains = (await rpc("tools/call", { name: "list_brains", arguments: {} })).result.content[0].text;
      return { list, brainsDesc, projectsDesc, emptyBrains };
    } finally { server.kill(); }
  };

  const claudeOut = await queryServer(claude);
  const byName = (list, n) => list.find(x => x.name === n);
  for (const name of ["open_dashboard", "check_tools", "save", "check_environment", "skill"]) {
    assert.doesNotMatch(byName(claudeOut.list, name).description, /Codex/i, `${name} must not mention Codex`);
  }
  assert.ok(byName(claudeOut.list, "check_tools").description.length <= 300);
  assert.doesNotMatch(byName(claudeOut.list, "setup_brain").inputSchema.properties.dashboard.description, /Codex/i);
  assert.doesNotMatch(claudeOut.brainsDesc, /Codex/i);
  assert.doesNotMatch(claudeOut.projectsDesc, /Codex/i);
  assert.doesNotMatch(claudeOut.emptyBrains, /Codex/i);

  const codexOut = await queryServer({ GTM_BRAIN_HOST: "" });
  assert.match(byName(codexOut.list, "open_dashboard").description, /open_in_codex/);
  assert.match(byName(codexOut.list, "check_tools").description, /Codex plugins/);
  assert.match(codexOut.brainsDesc, /in this Codex\./);
  assert.match(codexOut.projectsDesc, /Codex projects/);
  assert.match(codexOut.emptyBrains, /in Codex once/);

  // verifyRuntime succeeds on both hosts and passes GTM_BRAIN_HOST to server/server.mjs.
  const codexRuntime = verifyRuntime(P);
  assert.ok(codexRuntime.tools > 6);
  const claudeCheck = execFileSync(process.execPath, ["-e", `
    import { verifyRuntime } from ${JSON.stringify(join(P, "lib/plugin-runtime.mjs"))};
    console.log(JSON.stringify(verifyRuntime(${JSON.stringify(P)})));
  `], { encoding: "utf8", env: { ...process.env, ...claude } });
  assert.ok(JSON.parse(claudeCheck).tools > 6);
  const isolated = mkdtempSync(join(tmpdir(), "gtm-runtime-claude-"));
  t.after(() => { try { rmSync(isolated, { recursive: true, force: true }); } catch {} });
  mkdirSync(join(isolated, ".claude-plugin"), { recursive: true });
  mkdirSync(join(isolated, "server"), { recursive: true });
  writeFileSync(join(isolated, ".claude-plugin/plugin.json"), readFileSync(join(P, ".claude-plugin/plugin.json"), "utf8"));
  writeFileSync(join(isolated, "server/server.mjs"), `
    import { createInterface } from "node:readline";
    if (process.env.GTM_BRAIN_HOST !== "claude") process.exit(9);
    const v = JSON.parse((await import("node:fs")).readFileSync(${JSON.stringify(join(P, ".claude-plugin/plugin.json"))}, "utf8")).version;
    createInterface({ input: process.stdin }).on("line", l => {
      const m = JSON.parse(l);
      if (m.method === "initialize") console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { serverInfo: { name: "gtm-brain", version: v } } }));
      if (m.method === "tools/list") console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { tools: ["update_plugin", "upgrade_brain", "check_environment", "setup_brain", "remember", "query"].map(name => ({ name })) } }));
    });
  `);
  const isoRes = execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { verifyRuntime } from ${JSON.stringify(join(P, "lib/plugin-runtime.mjs"))};
    console.log(JSON.stringify(verifyRuntime(${JSON.stringify(isolated)})));
  `], { encoding: "utf8", env: { ...process.env, ...claude } });
  assert.equal(JSON.parse(isoRes).tools, 6);
});

test("AC4: connect.mjs --check under Claude parses plugins, claude.ai/MCP statuses, unknown lines, timeouts, and leaks no secrets", t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-connect-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const root = join(outer, "brain"), bin = join(outer, "bin"), cdir = join(outer, "claude-cfg"), codexFake = join(outer, "codex-home");
  mkdirSync(root); mkdirSync(bin); mkdirSync(cdir); mkdirSync(codexFake);
  for (const cmd of ["node", "git"]) writeFileSync(join(bin, cmd), `#!/bin/sh\nexec "${execFileSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" }).trim()}" "$@"\n`, { mode: 0o755 });
  writeFileSync(join(codexFake, "config.toml"), '[mcp_servers.codex_secret_only]\nurl = "https://codex.invalid/CODEX_SECRET_LEAK"\n');
  writeFileSync(join(cdir, ".claude.json"), JSON.stringify({ projects: { "/tmp/x": {} }, secretToken: "CLAUDE_JSON_SECRET_LEAK" }));
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Claude Tools Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>", "--tools", "Attio, HubSpot, Calendar, BrokenTool, UnknownTool"], { cwd: root, stdio: "ignore", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });

  writeFileSync(join(bin, "claude"), `#!${process.execPath}
const a = process.argv.slice(2).join(" ");
if (a === "plugin list --available --json") {
  console.log(JSON.stringify({ installed: [], available: [{ pluginId: "hubspot-sales@claude-plugins-official", name: "hubspot-sales", marketplaceName: "claude-plugins-official" }] }));
} else if (a === "mcp list") {
  console.log("Checking MCP server health...");
  console.log("claude.ai Attio: https://mcp.attio.com/mcp - \\u2714 Connected");
  console.log("claude.ai Google Calendar: https://calendarmcp.googleapis.com/mcp/v1 - ! Needs authentication");
  console.log("brokentool: https://example.com/mcp - \\u2717 Failed to connect");
  console.log("unknowntool: https://example.com/mcp - ??? Unrecognized status");
  console.log("unparseable-raw-line");
} else process.exit(2);
`, { mode: 0o755 });

  const env = { ...process.env, ...claude, PATH: `${bin}:/usr/bin:/bin`, CLAUDE_CONFIG_DIR: cdir, CODEX_HOME: codexFake, GTM_BRAIN_NO_COMMIT: "1" };
  const r = spawnSync(process.execPath, [join(P, "scripts/gtm-brain-connect/connect.mjs"), "--check"], { cwd: root, encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  const toolsJson = JSON.parse(readFileSync(join(root, "work/tools.json"), "utf8"));
  assert.equal(toolsJson.attio.status, "installed");
  assert.equal(toolsJson.calendar.status, "installed, not signed in");
  assert.equal(toolsJson.brokentool.status, "failed to connect");
  assert.equal(toolsJson.unknowntool.status, "unknown");
  assert.equal(toolsJson["unparseable-raw-line"].status, "unknown");
  assert.match(r.stdout, /claude plugin install hubspot-sales@claude-plugins-official/);
  assert.match(r.stdout, /claude mcp login "claude\.ai Google Calendar"/);
  assert.match(r.stdout, /unknown/);
  assert.doesNotMatch(r.stdout + JSON.stringify(toolsJson), /CODEX_SECRET_LEAK|CLAUDE_JSON_SECRET_LEAK|codex_secret_only|~\/\.codex|codex plugin|codex mcp|open the Codex app/i);

  // Timeout check: hanging claude stub settles within bounded timeout as "not checked", never connected.
  const hangRoot = join(outer, "hang-brain"); mkdirSync(hangRoot);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Hang Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>", "--tools", "Attio"], { cwd: hangRoot, stdio: "ignore", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });
  writeFileSync(join(bin, "claude"), "#!/bin/sh\nsleep 30\n", { mode: 0o755 });
  const t0 = Date.now();
  const timed = spawnSync(process.execPath, [join(P, "scripts/gtm-brain-connect/connect.mjs"), "--check"], { cwd: hangRoot, encoding: "utf8", env: { ...env, GTM_BRAIN_CLAUDE_TIMEOUT: "200" } });
  const elapsed = Date.now() - t0;
  assert.equal(timed.status, 0, timed.stderr);
  assert.ok(elapsed < 5000, `timed check took ${elapsed}ms`);
  assert.match(timed.stdout, /not checked/);
  assert.doesNotMatch(timed.stdout, /installed/);
  const hangJson = JSON.parse(readFileSync(join(hangRoot, "work/tools.json"), "utf8"));
  assert.match(hangJson.attio.status, /not checked/);
});

test("AC5: project.mjs --list --available under Claude discovers deduplicated existing cwds safely and handles missing history", t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-proj-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const root = brain(), cdir = join(outer, "claude-cfg"), bin = join(outer, "bin");
  mkdirSync(cdir); mkdirSync(bin);
  for (const cmd of ["node", "git"]) writeFileSync(join(bin, cmd), `#!/bin/sh\nexec "${execFileSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" }).trim()}" "$@"\n`, { mode: 0o755 });
  const dirA = realpathSync(mkdtempSync(join(outer, "projA-"))), dirB = realpathSync(mkdtempSync(join(outer, "projB-")));
  const dirALink = join(outer, "projA-link"); symlinkSync(dirA, dirALink);
  const sessDir = join(cdir, "projects", "-Users-lossy-encoded-name"); mkdirSync(sessDir, { recursive: true });
  writeFileSync(join(sessDir, "11111111-1111-4111-8111-111111111111.jsonl"), [
    "{not valid json",
    JSON.stringify({ cwd: dirA, type: "user" }),
  ].join("\n") + "\n");
  writeFileSync(join(sessDir, "22222222-2222-4222-8222-222222222222.jsonl"), JSON.stringify({ cwd: join(outer, "does-not-exist") }) + "\n");
  writeFileSync(join(cdir, ".claude.json"), JSON.stringify({
    projects: { [dirALink]: { secret: "SECRET_IN_PROJECT_VALUE" }, [dirB]: {}, [join(outer, "missing-proj")]: {} },
    oauthAccount: { token: "SECRET_IN_OAUTH" },
  }));

  const env = { ...process.env, ...claude, PATH: `${bin}:/usr/bin:/bin`, CLAUDE_CONFIG_DIR: cdir };
  const out = execFileSync(process.execPath, [join(P, "skills/gtmb-project/project.mjs"), "--list", "--available"], { cwd: root, encoding: "utf8", env });
  const parsed = JSON.parse(out);
  assert.equal(parsed.codex, undefined);
  assert.equal(parsed.available.status, "ok");
  assert.deepEqual(parsed.available.projects.map(p => p.path).sort(), [dirA, dirB].sort());
  assert.doesNotMatch(out, /SECRET_IN_PROJECT_VALUE|SECRET_IN_OAUTH|lossy-encoded-name/);

  const missingDir = join(outer, "missing-claude-cfg");
  const missOut = execFileSync(process.execPath, [join(P, "skills/gtmb-project/project.mjs"), "--list", "--available"], { cwd: root, encoding: "utf8", env: { ...env, CLAUDE_CONFIG_DIR: missingDir } });
  const missParsed = JSON.parse(missOut);
  assert.equal(missParsed.available.status, "unavailable");
  assert.deepEqual(missParsed.available.projects, []);
});

test("AC6: under Claude, user skills mirror into <brain>/.claude/skills with git exclude, preserve hand-edited folders, clean dangling links, and skip CODEX_HOME installer", async t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-skills-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const codexWithInstaller = join(outer, "codex-home"), sentinel = join(outer, "installer-ran");
  const installerDir = join(codexWithInstaller, "skills", ".system", "skill-installer", "scripts");
  mkdirSync(installerDir, { recursive: true });
  writeFileSync(join(installerDir, "install-skill-from-github.py"), `import pathlib; pathlib.Path(${JSON.stringify(sentinel)}).write_text("ran")\n`);

  const root = realpathSync(mkdtempSync(join(outer, "brain-")));
  execFileSync("git", ["init", "-q", root]); execFileSync("git", ["-C", root, "config", "commit.gpgsign", "false"]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Claude Skills Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>"], { cwd: root, stdio: "ignore", env: { ...process.env, CODEX_HOME: codexWithInstaller } });

  // Under Codex, creating a skill never creates <brain>/.claude/skills.
  const codexBrain = realpathSync(mkdtempSync(join(outer, "codex-brain-")));
  execFileSync("git", ["init", "-q", codexBrain]); execFileSync("git", ["-C", codexBrain, "config", "commit.gpgsign", "false"]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Codex Skills Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>"], { cwd: codexBrain, stdio: "ignore", env: { ...process.env, CODEX_HOME: codexWithInstaller } });
  execFileSync(process.execPath, [join(P, "scripts/gtm-brain-skills/skill.mjs"), ".", "--create", "--title", "Codex Check", "--description", "Check Codex.", "--body", "Run check."], { cwd: codexBrain, encoding: "utf8", env: { ...process.env, CODEX_HOME: codexWithInstaller } });
  assert.equal(existsSync(join(codexBrain, ".claude/skills")), false);

  // Real hand-edited folder in <brain>/.claude/skills must survive untouched.
  const handDir = join(root, ".claude/skills/gtmb-hand-edited"); mkdirSync(handDir, { recursive: true });
  writeFileSync(join(handDir, "SKILL.md"), "---\nname: gtmb-hand-edited\ndescription: Hand edited.\n---\nKeep me.\n");
  const claudeEnv = { ...process.env, ...claude, PLUGIN_ROOT: P, CODEX_HOME: codexWithInstaller, GTM_BRAIN_NO_OPEN: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NO_VERSION_CHECK: "1" };

  const created = execFileSync(process.execPath, [join(P, "scripts/gtm-brain-skills/skill.mjs"), ".", "--create", "--title", "Circle event", "--description", "Create a Circle event.", "--body", "1. Ask."], { cwd: root, encoding: "utf8", env: claudeEnv });
  assert.doesNotMatch(created, /Codex|quit and reopen/i);
  const mirrorLink = join(root, ".claude/skills/gtmb-circle-event");
  assert.ok(lstatSync(mirrorLink).isSymbolicLink());
  assert.equal(readlinkSync(mirrorLink), join(root, ".agents/skills/gtmb-circle-event"));
  assert.match(readFileSync(join(root, ".git/info/exclude"), "utf8"), /^\/\.claude\/skills\/gtmb-circle-event$/m);
  assert.equal(execFileSync("git", ["-C", root, "status", "--porcelain", "--untracked-files=all", "--", ".claude/skills/gtmb-circle-event"], { encoding: "utf8" }).trim(), "");

  // Install via GTM_BRAIN_SKILL_SOURCE fixture leaves CODEX_HOME bundled installer untouched.
  const files = {
    "skills/sales/SKILL.md": "---\nname: sales\ndescription: Run weekly sales review.\n---\n\n# Sales\n\nOpen CRM.\n",
  };
  const srv = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/raw/")) { res.writeHead(200); return res.end(files[url.pathname.slice(5)]); }
    if (url.pathname === "/repos/acme/skills/contents/skills/sales") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify([{ name: "SKILL.md", path: "skills/sales/SKILL.md", type: "file", download_url: `http://127.0.0.1:${srv.address().port}/raw/skills/sales/SKILL.md` }]));
    }
    res.writeHead(404); res.end("[]");
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  t.after(() => srv.close());
  const installedOut = await new Promise((resolvePromise, reject) => execFile(process.execPath, [join(P, "scripts/gtm-brain-skills/skill.mjs"), ".", "--install", "--repo", "acme/skills", "--path", "skills/sales"], { cwd: root, encoding: "utf8", env: { ...claudeEnv, GTM_BRAIN_SKILL_SOURCE: `http://127.0.0.1:${srv.address().port}` } }, (e, stdout, stderr) => e ? reject(Object.assign(e, { stderr })) : resolvePromise(stdout)));
  assert.doesNotMatch(installedOut, /Codex|quit and reopen/i);
  assert.equal(existsSync(sentinel), false, "CODEX_HOME bundled installer must never run on Claude");
  assert.ok(lstatSync(join(root, ".claude/skills/gtmb-sales")).isSymbolicLink());

  // Brain-root session-start.sh reconciles pulled skills even when $project is empty.
  mkdirSync(join(root, ".agents/skills/gtmb-pulled"), { recursive: true });
  writeFileSync(join(root, ".agents/skills/gtmb-pulled/SKILL.md"), "---\nname: gtmb-pulled\ndescription: Pulled skill.\n---\n# Pulled\n");
  execFileSync("bash", [`${P}/session/session-start.sh`], { cwd: root, encoding: "utf8", env: claudeEnv, input: payload("SessionStart", root) });
  assert.ok(lstatSync(join(root, ".claude/skills/gtmb-pulled")).isSymbolicLink());

  const listedOut = execFileSync(process.execPath, [join(P, "scripts/gtm-brain-skills/skill.mjs"), ".", "--list"], { cwd: root, encoding: "utf8", env: claudeEnv });
  assert.doesNotMatch(listedOut, /Codex|quit and reopen/i);
  assert.match(listedOut, /\/gtm-brain:gtmb-todo/);

  const removedOut = execFileSync(process.execPath, [join(P, "scripts/gtm-brain-skills/skill.mjs"), ".", "--remove", "gtmb-circle-event"], { cwd: root, encoding: "utf8", env: claudeEnv });
  assert.doesNotMatch(removedOut, /Codex|quit and reopen/i);
  assert.equal(existsSync(mirrorLink), false);
  let dangling = false; try { lstatSync(mirrorLink); dangling = true; } catch {}
  assert.equal(dangling, false, "zero dangling links on remove");
  assert.match(readFileSync(join(handDir, "SKILL.md"), "utf8"), /Keep me\./, "real hand-edited folder preserved");
});

test("PARITY-2 AC2: GTM_BRAIN_HOST=claude scheduled-run.sh and daily-run.mjs invoke claude with isolated vs full-connector flags", async t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-compile-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const root = join(outer, "brain"), bin = join(outer, "bin"), codexFake = join(outer, "codex-home");
  mkdirSync(root); mkdirSync(bin); mkdirSync(codexFake);
  for (const cmd of ["node", "git", "bash", "date", "mkdir", "mktemp", "rm", "tr", "cat"]) {
    const p = execFileSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" }).trim();
    writeFileSync(join(bin, cmd), `#!/bin/sh\nexec "${p}" "$@"\n`, { mode: 0o755 });
  }
  writeFileSync(join(codexFake, "config.toml"), 'model = "codex-secret-model"\nmodel_provider = "azure"\n');
  execFileSync("git", ["init", "-q", root]);
  execFileSync("git", ["-C", root, "config", "commit.gpgsign", "false"]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Claude Compile Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>"], { cwd: root, stdio: "ignore", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });
  lib.appendMemory(root, "icp", { authors: ["ann-lee"], content: "Acme wants an annual pilot." });

  const callsFile = join(outer, "claude-calls.jsonl");
  writeFileSync(join(bin, "claude"), `#!${process.execPath}
const fs = require("node:fs"), { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
if (args[0] === "--help") { console.log("  --permission-mode <mode>\\n  --permission-prompts <target>"); process.exit(0); }
const prompt = fs.readFileSync(0, "utf8");
fs.appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify({ args, prompt, run: process.env.GTM_BRAIN_RUN, host: process.env.GTM_BRAIN_HOST }) + "\\n");
const facts = execFileSync(process.execPath, [${JSON.stringify(join(P, "scripts/gtm-brain-compile/compile.mjs"))}, ".", "--facts", "icp"], { encoding: "utf8" });
const asOf = facts.match(/^as_of: (\\S+)/m)[1];
const memId = facts.match(/\\bm_[a-z0-9]+\\b/)[0];
execFileSync(process.execPath, [${JSON.stringify(join(P, "scripts/gtm-brain-compile/compile.mjs"))}, ".", "--apply", "icp", "--by", "schedule", "--as-of", asOf, "--summary", "Acme wants an annual pilot [" + memId + "].", "--now", ""], { stdio: "ignore" });
console.log(JSON.stringify({ type: "result", is_error: false, num_turns: 2, result: "Compiled icp.", session_id: "sess-ac2-1", usage: { input_tokens: 100, cache_read_input_tokens: 200, cache_creation_input_tokens: 50, output_tokens: 25 } }));
`, { mode: 0o755 });

  // No codex on PATH; CODEX_HOME points at custom provider config that Claude must never read.
  const env = { ...process.env, ...claude, PLUGIN_ROOT: P, PATH: `${bin}:/usr/bin:/bin`, CODEX_HOME: codexFake, CLAUDE_CONFIG_DIR: join(outer, "claude-cfg"), GTM_BRAIN_NO_COMMIT: "1" };
  const r = spawnSync("bash", [join(P, "scripts/gtm-brain-schedule/scheduled-run.sh"), root], { cwd: root, encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const calls = readFileSync(callsFile, "utf8").trim().split("\n").map(l => JSON.parse(l));
  assert.equal(calls.length, 1);
  const argv = calls[0].args;
  assert.ok(argv.includes("-p"));
  assert.ok(argv.includes("--strict-mcp-config"));
  assert.ok(argv.includes("--no-session-persistence"));
  assert.equal(argv[argv.indexOf("--output-format") + 1], "json");
  assert.equal(argv[argv.indexOf("--allowedTools") + 1], "mcp__gtm_brain__*");
  assert.equal(argv[argv.indexOf("--permission-mode") + 1], "dontAsk");
  assert.equal(argv[argv.indexOf("--permission-prompts") + 1], "none");
  for (const bad of ["--bare", "--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "bypassPermissions"]) {
    assert.ok(!argv.includes(bad), `forbidden flag ${bad} must not appear`);
  }
  const mcp = JSON.parse(argv[argv.indexOf("--mcp-config") + 1]);
  assert.deepEqual(Object.keys(mcp.mcpServers), ["gtm_brain"]);
  assert.match(mcp.mcpServers.gtm_brain.args[0], /server\/server\.mjs$/);
  assert.deepEqual(mcp.mcpServers.gtm_brain.env, { GTM_BRAIN_HOST: "claude", GTM_BRAIN_RUN: "schedule", GTM_BRAIN_TOOLSET: "compile" });
  assert.match(calls[0].prompt, /# Compilation procedure/);
  assert.doesNotMatch(JSON.stringify(argv), /codex-secret-model|azure/);

  // Older claude CLI without --permission-prompts omits that flag while keeping dontAsk.
  const oldBin = join(outer, "old-bin"); mkdirSync(oldBin);
  writeFileSync(join(oldBin, "claude"), `#!/bin/sh\n[ "$1" = "--help" ] && { echo "  --permission-mode <mode>"; exit 0; }\nexit 0\n`, { mode: 0o755 });
  const oldCmd = host(claude).compile;
  const savedPath = process.env.PATH;
  process.env.PATH = `${oldBin}:${savedPath}`;
  try {
    const spec = oldCmd.command(P, "schedule");
    assert.equal(spec.args[spec.args.indexOf("--permission-mode") + 1], "dontAsk");
    assert.ok(!spec.args.includes("--permission-prompts"));
  } finally { process.env.PATH = savedPath; }

  // daily-run.mjs non-slim path preserves user connectors (no --strict-mcp-config, no --allowedTools restriction) and closes stdin.
  const dailyLog = join(outer, "daily-call.json");
  writeFileSync(join(bin, "claude"), `#!${process.execPath}
const fs = require("node:fs");
if (process.argv[2] === "--help") { console.log("--permission-prompts"); process.exit(0); }
fs.writeFileSync(${JSON.stringify(dailyLog)}, JSON.stringify({ args: process.argv.slice(2), prompt: fs.readFileSync(0, "utf8") }));
`, { mode: 0o755 });
  const child = spawn(process.execPath, [join(P, "scripts/gtm-brain-schedule/daily-run.mjs"), root, "ann-lee"], {
    env: { ...env, GTM_BRAIN_CAPTURE: "off" }, stdio: ["pipe", "ignore", "pipe"], detached: process.platform !== "win32",
  });
  let derr = ""; child.stderr.on("data", d => derr += d); child.stdin.on("error", () => {});
  child.stdin.write("Caller input must stay private.");
  const exit = await new Promise(res => { const tm = setTimeout(() => res("timeout"), 5000); child.on("exit", (code, sig) => { clearTimeout(tm); res({ code, sig }); }); });
  child.stdin.destroy();
  assert.deepEqual(exit, { code: 0, sig: null }, derr);
  const daily = JSON.parse(readFileSync(dailyLog, "utf8"));
  assert.ok(daily.args.includes("-p"));
  assert.equal(daily.args[daily.args.indexOf("--permission-mode") + 1], "dontAsk");
  assert.ok(!daily.args.includes("--strict-mcp-config"), "daily-run preserves user connectors");
  assert.ok(!daily.args.includes("--allowedTools"), "daily-run preserves connector tools");
  assert.doesNotMatch(daily.prompt, /Caller input must stay private/);
});

test("PARITY-2 AC3: run-usage.mjs, recordRunThread, and host.mjs can compile respect GTM_BRAIN_HOST=claude and keep Codex parity", t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-usage-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const cBrain = join(outer, "claude-brain"), xBrain = join(outer, "codex-brain");
  mkdirSync(join(cBrain, "work"), { recursive: true }); mkdirSync(join(xBrain, "work"), { recursive: true });

  const claudeFixture = JSON.stringify({
    type: "result", is_error: false, num_turns: 3, result: "Compiled icp.",
    session_id: "claude-sess-99",
    usage: { input_tokens: 120, cache_read_input_tokens: 300, cache_creation_input_tokens: 40, output_tokens: 55 },
  });
  const uClaude = spawnSync(process.execPath, [join(P, "scripts/gtm-brain-compile/run-usage.mjs"), cBrain, "schedule"], {
    input: claudeFixture + "\n", encoding: "utf8", env: { ...process.env, ...claude, GTM_BRAIN_NO_COMMIT: "1" },
  });
  assert.equal(uClaude.status, 0, uClaude.stderr);
  assert.match(uClaude.stdout, /Compiled icp\./);
  const cRun = JSON.parse(readFileSync(join(cBrain, "work/runs.jsonl"), "utf8").trim());
  assert.deepEqual([cRun.by, cRun.thread, cRun.turns, cRun.input, cRun.cached, cRun.output], ["schedule", "claude-sess-99", 3, 460, 300, 55]);
  const cLog = readFileSync(join(cBrain, "work/hooks.log"), "utf8");
  assert.doesNotMatch(cLog, /codex:\/\//);
  assert.match(cLog, /claude --resume claude-sess-99/);
  assert.equal(JSON.parse(readFileSync(join(cBrain, "work/compile.json"), "utf8")).thread, "claude-sess-99");

  const codexFixture = [
    JSON.stringify({ type: "thread.started", thread_id: "codex-sess-1" }),
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Compiled icp." } }),
    JSON.stringify({ type: "turn.completed", usage: { input_tokens: 500, cached_input_tokens: 400, output_tokens: 20 } }),
  ].join("\n") + "\n";
  const uCodex = spawnSync(process.execPath, [join(P, "scripts/gtm-brain-compile/run-usage.mjs"), xBrain, "schedule"], {
    input: codexFixture, encoding: "utf8", env: { ...process.env, GTM_BRAIN_HOST: "", GTM_BRAIN_NO_COMMIT: "1" },
  });
  assert.equal(uCodex.status, 0, uCodex.stderr);
  const xRun = JSON.parse(readFileSync(join(xBrain, "work/runs.jsonl"), "utf8").trim());
  assert.deepEqual([xRun.by, xRun.thread, xRun.turns, xRun.input, xRun.cached, xRun.output], ["schedule", "codex-sess-1", 1, 500, 400, 20]);
  assert.match(readFileSync(join(xBrain, "work/hooks.log"), "utf8"), /codex:\/\/threads\/codex-sess-1/);

  const largeRecord = size => JSON.stringify({ type: "item.completed", item: { type: "command_execution", aggregated_output: "x".repeat(size) } }) + "\n";
  const firstLineEnd = codexFixture.indexOf("\n") + 1;
  for (const [label, middle, truncated] of [
    ["many-records", largeRecord(1024 * 1024).repeat(17), false],
    ["oversized-record", largeRecord(17 * 1024 * 1024), true],
  ]) {
    const brain = join(outer, label);
    mkdirSync(brain);
    const run = spawnSync(process.execPath, [join(P, "scripts/gtm-brain-compile/run-usage.mjs"), brain, "schedule"], {
      input: codexFixture.slice(0, firstLineEnd) + middle + codexFixture.slice(firstLineEnd).trimEnd(),
      encoding: "utf8", env: { ...process.env, GTM_BRAIN_HOST: "", GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_USAGE_MAX_BYTES: "" },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Compiled icp\./);
    assert.equal(run.stdout.includes("truncated at buffer limit"), truncated);
    const { thread, turns, input, cached, output } = JSON.parse(readFileSync(join(brain, "work/runs.jsonl"), "utf8"));
    assert.deepEqual({ thread, turns, input, cached, output }, { thread: "codex-sess-1", turns: 1, input: 500, cached: 400, output: 20 });
  }

  // Direct recordRunThread under Claude emits claude --resume, never codex://
  const recOut = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const lib = await import(${JSON.stringify(join(P, "lib/brain.mjs"))});
    lib.recordRunThread(${JSON.stringify(cBrain)}, "background", { session_id: "claude-bg-7" });
  `], { encoding: "utf8", env: { ...process.env, ...claude } });
  assert.equal(recOut.status, 0, recOut.stderr);
  const cLogAfter = readFileSync(join(cBrain, "work/hooks.log"), "utf8");
  assert.doesNotMatch(cLogAfter, /codex:\/\//);
  assert.match(cLogAfter, /background claude --resume claude-bg-7/);

  // host.mjs can compile checks claude (not codex) when GTM_BRAIN_HOST=claude
  const claudeBin = join(outer, "c-bin"), codexOnlyBin = join(outer, "x-bin");
  mkdirSync(claudeBin); mkdirSync(codexOnlyBin);
  writeFileSync(join(claudeBin, "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  writeFileSync(join(codexOnlyBin, "codex"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const canYes = spawnSync(process.execPath, [join(P, "lib/host.mjs"), "can", "compile"], { env: { ...process.env, ...claude, PATH: claudeBin } });
  assert.equal(canYes.status, 0);
  const canNo = spawnSync(process.execPath, [join(P, "lib/host.mjs"), "can", "compile"], { env: { ...process.env, ...claude, PATH: codexOnlyBin } });
  assert.equal(canNo.status, 1, "missing claude exits 1 even when codex is on PATH");
});

test("PARITY-2 AC4 & Break: failing, timed-out, tampered-args, and oversized runs under Claude leave zero locks and log Claude Code", t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-fail-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const root = join(outer, "brain"), bin = join(outer, "bin");
  mkdirSync(root); mkdirSync(bin);
  for (const cmd of ["node", "git", "bash", "date", "mkdir", "mktemp", "rm", "tr", "cat", "sed", "mv", "sleep"]) {
    const p = execFileSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" }).trim();
    writeFileSync(join(bin, cmd), `#!/bin/sh\nexec "${p}" "$@"\n`, { mode: 0o755 });
  }
  execFileSync("git", ["init", "-q", root]);
  execFileSync("git", ["-C", root, "config", "commit.gpgsign", "false"]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Claude Fail Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>"], { cwd: root, stdio: "ignore", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });
  lib.appendMemory(root, "icp", { authors: ["ann-lee"], content: "Needs summary." });

  const env = { ...process.env, ...claude, PLUGIN_ROOT: P, PATH: `${bin}:/usr/bin:/bin`, CLAUDE_CONFIG_DIR: join(outer, "claude-cfg"), GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_COMPILE_DELAY: "0", GTM_BRAIN_COMPILE_RETRY: "0" };

  // 1) Failing claude exit 1
  writeFileSync(join(bin, "claude"), '#!/bin/sh\n[ "$1" = "--help" ] && exit 0\necho "auth failed" >&2\nexit 1\n', { mode: 0o755 });
  const failRes = spawnSync("bash", [join(P, "scripts/gtm-brain-schedule/scheduled-run.sh"), root], { cwd: root, encoding: "utf8", env });
  assert.notEqual(failRes.status, 0);
  const log1 = readFileSync(join(root, "work/hooks.log"), "utf8");
  assert.match(log1, /failed: Claude Code exited with an error or timed out/);
  assert.doesNotMatch(log1, /codex exec/);
  assert.equal(existsSync(join(root, "work/compile.lock")), false);

  // 2) Timed-out claude via background-compile.sh leaves zero lock files
  writeFileSync(join(bin, "claude"), '#!/bin/sh\n[ "$1" = "--help" ] && exit 0\nsleep 30\n', { mode: 0o755 });
  const bgRes = spawnSync("bash", [join(P, "scripts/gtm-brain-compile/background-compile.sh"), root], {
    cwd: root, encoding: "utf8", env: { ...env, GTM_BRAIN_COMPILE_TIMEOUT_MS: "250" }, timeout: 20000,
  });
  assert.notEqual(bgRes.status, 0);
  assert.equal(existsSync(join(root, "work/compile.lock")), false, "lock released after timeout");
  assert.equal(readdirSync(join(root, "work")).some(f => f.includes("compile.lock") || f.startsWith("compile-run.")), false);

  // 3) Privilege edge: validateArgs rejects tampered flags before claude ever starts
  const valid = host(claude).compile.command(P, "schedule", undefined, { probe: false }).args;
  assert.equal(host(claude).compile.validateArgs(valid), true);
  for (const bad of [
    ["--bare", ...valid],
    [...valid, "--dangerously-skip-permissions"],
    valid.map(x => x === "dontAsk" ? "bypassPermissions" : x),
    valid.filter(x => x !== "--strict-mcp-config"),
    valid.map(x => x === "mcp__gtm_brain__*" ? "*" : x),
    [],
  ]) assert.equal(host(claude).compile.validateArgs(bad), false, `must reject ${JSON.stringify(bad)}`);

  // 4) Resource exhaustion: run-usage bounds oversized stdin safely
  const overRes = spawnSync(process.execPath, [join(P, "scripts/gtm-brain-compile/run-usage.mjs"), root, "schedule"], {
    input: "noise ".repeat(200), encoding: "utf8", env: { ...env, GTM_BRAIN_USAGE_MAX_BYTES: "64" },
  });
  assert.equal(overRes.status, 0, overRes.stderr);
  assert.match(overRes.stdout, /truncated at buffer limit/);
});

test("PARITY-2 AC5: Claude dual scheduling texts emit Desktop Scheduled + runnable OS cron command without Codex or /tmp", t => {
  const outer = mkdtempSync(join(tmpdir(), "gtm-claude-sched-"));
  t.after(() => { try { rmSync(outer, { recursive: true, force: true }); } catch {} });
  const root = join(outer, "brain"), bin = join(outer, "bin");
  mkdirSync(root); mkdirSync(bin);
  for (const cmd of ["node", "git", "bash", "date", "mkdir", "mktemp", "rm", "tr", "cat"]) {
    const p = execFileSync("sh", ["-c", `command -v ${cmd}`], { encoding: "utf8" }).trim();
    writeFileSync(join(bin, cmd), `#!/bin/sh\nexec "${p}" "$@"\n`, { mode: 0o755 });
  }
  const cronCalls = join(outer, "cron-calls.log");
  writeFileSync(join(bin, "claude"), `#!${process.execPath}
const fs = require("node:fs"), { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
if (args[0] === "--help") { console.log("--permission-prompts"); process.exit(0); }
fs.appendFileSync(${JSON.stringify(cronCalls)}, args.join(" ") + "\\n");
const facts = execFileSync(process.execPath, [${JSON.stringify(join(P, "scripts/gtm-brain-compile/compile.mjs"))}, ".", "--facts", "company"], { encoding: "utf8" });
const asOf = facts.match(/^as_of: (\\S+)/m)[1];
const memId = facts.match(/\\bm_[a-z0-9]+\\b/)[0];
execFileSync(process.execPath, [${JSON.stringify(join(P, "scripts/gtm-brain-compile/compile.mjs"))}, ".", "--apply", "company", "--by", "schedule", "--as-of", asOf, "--summary", "Claude Sched Co test [" + memId + "].", "--now", ""], { stdio: "ignore" });
console.log(JSON.stringify({ type: "result", is_error: false, num_turns: 1, result: "Compiled company.", session_id: "sess-cron-1", usage: { input_tokens: 10, output_tokens: 5 } }));
`, { mode: 0o755 });
  execFileSync("git", ["init", "-q", root]);
  execFileSync("git", ["-C", root, "config", "commit.gpgsign", "false"]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "Claude Sched Co", "--one-liner", "Testing", "--owner", "Ann Lee <ann@example.test>"], { cwd: root, stdio: "ignore", env: { ...process.env, GTM_BRAIN_NO_COMMIT: "1" } });

  assert.equal(host(claude).scheduledTasks, true);
  const guide = host(claude).texts.scheduleGuide({ root: "/Users/ann/brain", pluginRoot: P });
  assert.match(guide, /Claude Desktop.*Scheduled -> New scheduled task.*Automatically approve/);
  assert.match(guide, /\/loop and CronCreate are in-session only/);
  assert.match(guide, /cloud scheduled tasks run on fresh clones/);
  assert.match(guide, /scheduled-run\.sh/);
  assert.match(guide, /PATH=/);
  assert.doesNotMatch(guide, /Codex|request_user_input|\/tmp/);

  const savedPath = process.env.PATH;
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  let cronLine;
  try {
    cronLine = host(claude).texts.scheduleCron(root, P);
  } finally { process.env.PATH = savedPath; }
  assert.match(cronLine, /^0 20 \* \* 0 /);
  assert.doesNotMatch(cronLine, /\/tmp\/gtm-brain-compile\.log/);
  const cronCmd = cronLine.replace(/^0 20 \* \* 0 /, "");
  const cronRun = spawnSync("/bin/sh", ["-c", cronCmd], { cwd: outer, encoding: "utf8", env: { ...process.env, PLUGIN_ROOT: P, CLAUDE_CONFIG_DIR: join(outer, "claude-cfg"), GTM_BRAIN_NO_COMMIT: "1" } });
  assert.equal(cronRun.status, 0, cronRun.stderr + cronRun.stdout);
  assert.ok(existsSync(cronCalls), "emitted cron command ran fake claude");
  assert.ok(existsSync(join(root, "work/compile.log")), "private compile.log written in brain workDir");

  const setupDoc = readFileSync(join(repo, "docs/SETUP.md"), "utf8");
  const cmdDoc = readFileSync(join(repo, "docs/COMMANDS.md"), "utf8");
  assert.doesNotMatch(setupDoc, /\| Schedules \| None:/);
  assert.match(setupDoc, /Claude Desktop.*Scheduled/);
  assert.match(setupDoc, /GTM_BRAIN_HOST=claude/);
  assert.match(cmdDoc, /Claude Desktop.*Scheduled/);
  assert.match(cmdDoc, /GTM_BRAIN_HOST=claude/);
});
