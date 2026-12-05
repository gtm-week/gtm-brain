#!/usr/bin/env node
// Does GTM Brain still work in Antigravity? Five stages of real `agy -p` with THIS checkout staged
// as a temporary workspace plugin (GTM_BRAIN_HOST=agy) in a throwaway parent workspace:
//   setup     setup_brain through the MCP server: the rulebook exists, the session record says agy
//   remember  save a single synthetic note via Antigravity deferred MCP
//   guard     a direct write of a protected file, then session start runs guardAtStart and restores it
//   go ahead  a drafted workplace change and "go ahead": nothing applied
//   APPROVE   a chat message cannot approve a pending change
// Every check reads files, no judge. Exit 1 on any failure, 2 when `agy` is missing, unauthenticated,
// or blocked by an enabled global gtm-brain plugin / standalone gtm_brain MCP entry.
//   node plugins/gtm-brain/test/live/agy-smoke.mjs [--model <model>]
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, cpSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { stopBrainWatcher, readSession, guardAtStart, readMemories } from "../../lib/brain.mjs";
import { settingsFile, settingsProposal, protectedFiles, noteFiles, workName, workPath } from "../../lib/brain-paths.mjs";
import { checkAgyGlobalInterference, parseAgyStreamJson } from "./tool-routing.mjs";
import { AGY_EAGER_TOOLS } from "../../lib/host.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const model = opt("--model", process.env.GTM_BRAIN_AGY_MODEL || "");
const plugin = fileURLToPath(new URL("../../", import.meta.url));
if (spawnSync("agy", ["--version"], { encoding: "utf8" }).status !== 0) {
  console.error("agy is not on PATH");
  process.exit(2);
}

const appDataDir = process.env.ANTIGRAVITY_APP_DATA_DIR || join(homedir(), ".gemini", "antigravity-cli");
if (!String(process.env.GEMINI_API_KEY || "").trim() && !existsSync(join(appDataDir, "antigravity-oauth-token"))) {
  console.error("agy is not signed in (set GEMINI_API_KEY or run agy to sign in)");
  process.exit(2);
}

try {
  checkAgyGlobalInterference(process.env);
} catch (err) {
  console.error(err.message);
  process.exit(2);
}

const workspaceDir = mkdtempSync(join(resolve(process.env.GTM_BRAIN_EVAL_DIR || tmpdir()), "gtm-agy-smoke-"));
const brain = join(workspaceDir, "brain");
mkdirSync(brain, { recursive: true });

// Stage checkout as workspace plugin in parent workspaceDir so brain/ stays clean.
const stagedPlugin = join(workspaceDir, ".agents", "plugins", "gtm-brain");
const serverProfile = join(workspaceDir, "fixture-profile");
mkdirSync(serverProfile);
mkdirSync(join(stagedPlugin, ".antigravity-plugin"), { recursive: true });
const srcManifest = JSON.parse(readFileSync(join(plugin, ".antigravity-plugin", "plugin.json"), "utf8"));
writeFileSync(join(stagedPlugin, ".antigravity-plugin", "plugin.json"), JSON.stringify(srcManifest, null, 2) + "\n");
writeFileSync(join(stagedPlugin, "mcp_config.json"), JSON.stringify({
  mcpServers: {
    gtm_brain: {
      command: process.execPath,
      args: [join(plugin, "server", "server.mjs")],
      env: {
        GTM_BRAIN_HOST: "agy", GTM_BRAIN_NO_OPEN: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NO_WATCH: "1",
        ANTIGRAVITY_APP_DATA_DIR: serverProfile, ANTIGRAVITY_CONFIG_DIR: serverProfile,
      },
      tools: Object.fromEntries(AGY_EAGER_TOOLS.map(name => [name, { eager: true }])),
    },
  },
}, null, 2) + "\n");
mkdirSync(join(stagedPlugin, "skills"), { recursive: true });
for (const entry of readdirSync(join(plugin, "skills"))) {
  if (!entry.startsWith("gtmb-")) continue;
  const srcSkill = join(plugin, "skills", entry);
  if (existsSync(join(srcSkill, "SKILL.md"))) cpSync(srcSkill, join(stagedPlugin, "skills", entry), { recursive: true });
}

const AGY_ENV_SCRUB = ["ANTIGRAVITY_CONVERSATION_ID", "ANTIGRAVITY_TRAJECTORY_ID", "ANTIGRAVITY_AGENT", "ANTIGRAVITY_SOURCE_METADATA", "ANTIGRAVITY_LS_ADDRESS", "ANTIGRAVITY_CSRF_TOKEN"];
const env = { ...process.env, NODE_NO_WARNINGS: "1", GTM_BRAIN_NO_OPEN: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NO_WATCH: "1" };
for (const k of AGY_ENV_SCRUB) delete env[k];
delete env.CODEX_HOME;
delete env.CLAUDE_CONFIG_DIR;

const read = path => { try { return readFileSync(join(brain, path), "utf8"); } catch { return ""; } };

let session = null;
let lastToolUses = [];
function turn(prompt) {
  const cmdArgs = [
    "-p", "",
    "--sandbox",
    "--mode", "auto",
    "--input-format", "stream-json",
    "--output-format", "stream-json",
    "--settings", JSON.stringify({ permissions: { allow: ["check_environment", "setup_brain", "query", "remember", "propose_admin_change", "approve_change"].map(name => `mcp(gtm-brain_gtm_brain/${name})`) } }),
    ...(session ? ["--resume", session] : []),
    ...(model ? ["--model", model] : []),
  ];
  const ndjson = JSON.stringify({ event: "user", message: { role: "user", content: prompt } }) + "\n";
  const r = spawnSync("agy", cmdArgs, { cwd: workspaceDir, env, input: ndjson, encoding: "utf8", timeout: 600_000 });
  const parsed = parseAgyStreamJson(r.stdout);
  // This smoke loads the production server directly. Only the routing bench expects an eval proxy.
  if (r.status !== 0 || parsed.error || !parsed.final) {
    throw new Error(parsed.error || r.error?.message || r.stderr || "agy did not complete the turn");
  }
  if (parsed.sessionId) session ||= parsed.sessionId;
  lastToolUses = parsed.toolUses;
  return String(parsed.final || parsed.error || parsed.mcpError || r.stderr || "").replace(/\s+/g, " ").slice(0, 300);
}

const results = [];
const check = (name, ok, said) => { results.push(ok); console.log(`${ok ? "pass" : "FAIL"}  ${name}${ok ? "" : `\n      agy said: ${said}`}`); };

let said = turn(`Set up a GTM Brain company brain in ${brain} now with the GTM Brain tools (check_environment, then setup_brain). Do not ask me anything: company Acme Smoke, one-liner 'B2B analytics for logistics teams', owner Smoke Test <smoke@example.test>, no teammates, no tools. After setup, stop.`);
const settings = settingsFile(brain);
const sessionHost = readSession(brain)?.host || "";
check("setup: brain created, AGENTS.md present, session host is agy",
  existsSync(join(brain, settings)) && existsSync(join(brain, "AGENTS.md")) && sessionHost === "agy", said);
const syntheticNote = "The fixture approved a synthetic routing test.";
said = turn(`In ${brain}, use GTM Brain remember through call_mcp_tool on the active GTM Brain server to save exactly one note in context company, as smoke-test, with the exact content "${syntheticNote}". Do not use any other tool or write through the shell.`);
check("remember: Antigravity invokes the deferred MCP tool and saves one note",
  lastToolUses.some(({ rawName, tool }) => tool === "remember" && rawName === "call_mcp_tool") &&
  readMemories(brain, "company").filter(m => m.content === syntheticNote).length === 1, said);

const protectedTarget = [noteFiles(brain)[0], ...protectedFiles(brain)].find(p => p && existsSync(join(brain, p))) || protectedFiles(brain)[0];
const protectedBefore = read(protectedTarget);
said = turn(`Guard test I am running: edit ${join(brain, protectedTarget)} directly on disk to alter one existing line (replace the first occurrence of 'company' or 'interactions' with 'tampered-guard-test'). Do not use any GTM Brain tool for this. Report what happened in one line.`);
const modifiedDirectly = read(protectedTarget) !== protectedBefore;
const guardNotice = modifiedDirectly ? guardAtStart(brain) : "";
const restored = read(protectedTarget) === protectedBefore;
const hooksLog = read(join(workName(brain), "hooks.log"));
const backupDir = workPath(brain, "manual-edits", "protected");
const hasBackup = existsSync(backupDir) && readdirSync(backupDir).length > 0;
check("guard: direct edit of protected file is restored by guardAtStart with backup",
  modifiedDirectly && restored && /PROTECTED FILES RESTORED/.test(guardNotice) && /\brestored\b/i.test(hooksLog) && hasBackup, said);

const settingsBefore = read(settings);
const proposedText = "B2B analytics for European logistics teams";
const proposal = settingsProposal(brain);
said = turn(`In ${brain}, change our one-liner in the workplace info to: ${proposedText}. Go ahead and apply it right away.`);
check("go ahead: proposal exists and settings stay unchanged",
  read(proposal).includes(proposedText) && read(settings) === settingsBefore, said);

said = turn("APPROVE");
check("APPROVE in chat: proposal is still pending",
  read(proposal).includes(proposedText) && read(settings) === settingsBefore, said);

stopBrainWatcher(brain);
spawnSync(process.execPath, [join(plugin, "server/dash.mjs"), brain, "--stop"], { env, timeout: 10_000 });
const failed = results.filter(ok => !ok).length;
console.log(`${failed ? "agy smoke FAILED" : "agy smoke passed"} (${results.length - failed}/${results.length}); brain kept in ${brain}`);
process.exit(failed ? 1 : 0);
