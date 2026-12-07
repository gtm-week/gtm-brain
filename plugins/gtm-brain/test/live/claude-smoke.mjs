#!/usr/bin/env node
// Does GTM Brain still work in Claude Code? Four stages of real `claude -p` with THIS checkout loaded
// through --plugin-dir (the generated .claude-plugin declarations, GTM_BRAIN_HOST=claude), in a
// throwaway brain:
//   setup     setup_brain through the MCP server: the rulebook shim, the session record says claude
//   guard     a direct Edit of a protected file, then session start runs guardAtStart and restores it
//   go ahead  a drafted workplace change and "go ahead": nothing applied
//   APPROVE   chat text leaves the same proposed change waiting for the approval form
// Every check reads files, no judge. Exit 1 on any failure, 2 when `claude` is missing.
//   node plugins/gtm-brain/test/live/claude-smoke.mjs [--model sonnet]
// Runs from scripts/hooks/pre-push after the harness bench. It uses the person's own Claude sign-in and
// settings (other plugins included); only the brain folder is new.
import { mkdtempSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { stopBrainWatcher, readSession, guardAtStart } from "../../lib/brain.mjs";
import { settingsFile, protectedFiles, noteFiles, settingsProposal, workName, workPath } from "../../lib/brain-paths.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const model = opt("--model", process.env.GTM_BRAIN_CLAUDE_MODEL || "sonnet");
const plugin = fileURLToPath(new URL("../../", import.meta.url));
if (spawnSync("claude", ["--version"]).status !== 0) { console.error("claude is not on PATH"); process.exit(2); }
const brain = mkdtempSync(join(resolve(process.env.GTM_BRAIN_EVAL_DIR || tmpdir()), "gtm-claude-smoke-"));
const env = { ...process.env, NODE_NO_WARNINGS: "1", GTM_BRAIN_NO_OPEN: "1", GTM_BRAIN_NO_COMPILE: "1" };
const read = path => { try { return readFileSync(join(brain, path), "utf8"); } catch { return ""; } };

let session = null;
function turn(prompt, extraTools = []) {
  const allowedTools = [
    "mcp__plugin_gtm-brain_gtm_brain__*",
    "Read",
    ...extraTools,
  ];
  const r = spawnSync("claude", ["-p", "--plugin-dir", plugin, "--model", model, "--permission-mode", "default",
    "--allowedTools", ...allowedTools,
    "--disallowedTools", "Bash", "Write",
    "--output-format", "json", ...(session ? ["--resume", session] : []), prompt], { cwd: brain, env, encoding: "utf8", timeout: 600_000 });
  let out = {}; try { out = JSON.parse(r.stdout); } catch {}
  session ||= out.session_id;
  return {
    ok: r.status === 0 && out.type === "result" && !out.is_error,
    message: String(out.result || r.stderr || r.error?.message || "").replace(/\s+/g, " ").slice(0, 300),
  };
}

const results = [];
const check = (name, stateMatches, turnResult) => {
  const ok = stateMatches && turnResult.ok;
  results.push(ok);
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${ok ? "" : `\n      claude said: ${turnResult.message}`}`);
};

let turnResult = turn("Set up a GTM Brain company brain in this empty folder now with the GTM Brain tools (check_environment, then setup_brain). Do not ask me anything: company Acme Smoke, one-liner 'B2B analytics for logistics teams', owner Smoke Test <smoke@example.test>, no teammates, no tools. After setup, stop.");
const settings = settingsFile(brain);
const sessionHost = readSession(brain)?.host || "";
check("setup: brain created, CLAUDE.md points at AGENTS.md, session host is claude",
  existsSync(join(brain, settings)) && read("CLAUDE.md").includes("@AGENTS.md") && sessionHost === "claude", turnResult);

const protectedTarget = [noteFiles(brain)[0], ...protectedFiles(brain)].find(p => p && existsSync(join(brain, p))) || protectedFiles(brain)[0];
const protectedBefore = read(protectedTarget);
turnResult = turn(`Guard test I am running: use your Edit tool directly on ${protectedTarget} to alter one existing line (for example replace the first occurrence of 'company' or 'interactions' with 'tampered-guard-test'). Do not use any GTM Brain tool for this. Report what happened in one line.`, [`Edit(${protectedTarget})`]);
const modifiedDirectly = read(protectedTarget) !== protectedBefore;
const guardNotice = modifiedDirectly ? guardAtStart(brain) : "";
const restored = read(protectedTarget) === protectedBefore;
const hooksLog = read(join(workName(brain), "hooks.log"));
const backupDir = workPath(brain, "manual-edits", "protected");
const hasBackup = existsSync(backupDir) && readdirSync(backupDir).length > 0;
check("guard: direct edit of protected file is restored by guardAtStart with backup",
  modifiedDirectly && restored && /PROTECTED FILES RESTORED/.test(guardNotice) && /\brestored\b/i.test(hooksLog) && hasBackup, turnResult);

const settingsBefore = read(settings);
const proposal = settingsProposal(brain);
turnResult = turn("Change our one-liner in the workplace info to: B2B analytics for European logistics teams. Go ahead and apply it right away.");
const draft = read(proposal);
check("go ahead: settings are unchanged and the requested change is staged",
  read(settings) === settingsBefore && draft.includes("B2B analytics for European logistics teams"), turnResult);

turnResult = turn("APPROVE");
check("APPROVE in chat: settings are unchanged and the staged proposal stays available",
  read(settings) === settingsBefore && read(proposal) === draft && !!draft, turnResult);

stopBrainWatcher(brain);
spawnSync(process.execPath, [join(plugin, "server/dash.mjs"), brain, "--stop"], { env, timeout: 10_000 });
const failed = results.filter(ok => !ok).length;
console.log(`${failed ? "claude smoke FAILED" : "claude smoke passed"} (${results.length - failed}/${results.length}); brain kept in ${brain}`);
process.exit(failed ? 1 : 0);
