#!/usr/bin/env node
/* The assistant app GTM Brain runs in: Codex, Claude Code, or Antigravity. Everything that differs
   between hosts lives here, so no other file branches on the host. The host is GTM_BRAIN_HOST, set only
   by the generated host declarations (the MCP server); unset is Codex, so the Codex install needs nothing
   new. Children inherit it: operation scripts, background runs.
   Shell scripts (session/session-start.sh) ask through the CLI at the bottom:
     node host.mjs text <key> [args...]          one host-specific line, empty when the host has none
     node host.mjs can <compile|update-check>    exit 0 when this machine can
     node host.mjs rulebook <dir>                exit 0 when the host loads <dir>/AGENTS.md by itself
     node host.mjs compile <cmd|name|validate>   compile runner command, display name, or arg validation
   Depends only on lib/brain-paths.mjs, so lib/brain.mjs can import it. */
import { existsSync, readFileSync, readdirSync, statSync, realpathSync, openSync, readSync, closeSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, URL } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import { workName } from "./brain-paths.mjs";
import { SHIPPING_SOURCE, sourceUrl } from "./plugin-source.mjs";

let DatabaseSync;
{
  const emit = process.emitWarning;
  process.emitWarning = function (warning, ...rest) {
    const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
    if (type === "ExperimentalWarning" && /SQLite/i.test(String(warning?.message ?? warning))) return;
    return emit.call(this, warning, ...rest);
  };
  try { ({ DatabaseSync } = await import("node:sqlite")); } catch {} finally { process.emitWarning = emit; }
}

// Existing schedules and host configurations keep working after the product rename.
// An explicitly supplied new setting wins; this changes only the child process environment.
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith("GTM_OS_") && process.env[key.replace("GTM_OS_", "GTM_BRAIN_")] === undefined)
    process.env[key.replace("GTM_OS_", "GTM_BRAIN_")] = value;
}

export const HOSTS = ["codex", "claude", "agy"];
/* A memory names the chat it came from as {kind: <host>, ref: <chat id>}. Before 0.30 every chat was
   "codex". via stays "codex" for a chat on any host: older versions reject any other value. */
export const CHAT_KINDS = HOSTS;
export const isChatSource = s => !!s && CHAT_KINDS.includes(s.kind);
/* Each host's own home folder in a project: the other hosts' are off limits (texts.foreign). */
export const HOST_DIRS = [".codex", ".claude", ".gemini"];
export const PROJECT_SKILL_DIRS = [".agents/skills", ".claude/skills"];
export const AGY_EAGER_TOOLS = Object.freeze(["query", "ask_person", "approve_change", "compile_facts", "document"]);
export const COMPILE_TOOLS = Object.freeze(["compile_facts", "compile_apply", "compile_entity", "entity_facts", "render_dashboard", "query"]);
const AGY_COMPILE_SETTINGS = JSON.stringify({
  permissions: { allow: ["gtm-brain_gtm_brain", "gtm_brain"].flatMap(server =>
    COMPILE_TOOLS.map(tool => `mcp(${server}/${tool})`)) },
});


export function hostId(env = process.env) {
  const id = env.GTM_BRAIN_HOST || env.GTM_OS_HOST || "codex";
  if (!HOSTS.includes(id)) throw new Error(`GTM_BRAIN_HOST must be ${HOSTS.join(" or ")}, not ${id}`);
  return id;
}
const cli = (cmd, args) => JSON.parse(execFileSync(cmd, args, { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 4 * 1024 * 1024 }));
const onPath = cmd => (process.env.PATH || "").split(delimiter).some(d => d && existsSync(join(d, cmd)));
const real = p => { try { return realpathSync(p); } catch { return p; } };
const PLUGIN_ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const shQuote = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
function resolvedSchedulePath(cmd, env = process.env) {
  const dirs = [];
  const add = d => { if (d && !dirs.includes(d)) dirs.push(d); };
  for (const d of (env.PATH || "").split(delimiter)) if (d && existsSync(join(d, cmd))) { add(d); break; }
  add(join(env.HOME || homedir(), ".local", "bin"));
  add(dirname(process.execPath));
  for (const d of ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]) add(d);
  return dirs.join(delimiter);
}
const claudeHelpCache = new Map();
function claudeSupportsPermissionPrompts(env = process.env) {
  const dir = (env.PATH || "").split(delimiter).find(d => d && existsSync(join(d, "claude")));
  if (!dir) return false;
  const bin = join(dir, "claude");
  let key = bin;
  try { const st = statSync(bin); key = `${real(bin)}:${st.mtimeMs}:${st.size}`; } catch {}
  if (claudeHelpCache.has(key)) return claudeHelpCache.get(key);
  let ok = false;
  try {
    const help = execFileSync(bin, ["--help"], { encoding: "utf8", timeout: 2000, maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    ok = /(?:^|\s)--permission-prompts\b/.test(help);
  } catch {}
  claudeHelpCache.set(key, ok);
  return ok;
}
const SCHEDULE_PROMPT_DEFAULT = "Run the gtmb-sync skill as the scheduled run: compile every context whose summary is behind with by: schedule, render the dashboard. Do nothing else.";
const cronEntry = (cmd, envPrefix, root = ".", pluginRoot = PLUGIN_ROOT) => {
  const r = root === "<brain>" ? "<brain>" : resolve(root);
  const w = join(r, workName(r));
  return `0 20 * * 0 mkdir -p ${shQuote(w)} && PATH=${shQuote(resolvedSchedulePath(cmd))} ${envPrefix}/bin/bash ${shQuote(join(pluginRoot, "scripts/gtm-brain-schedule/scheduled-run.sh"))} ${shQuote(r)} >> ${shQuote(join(w, "compile.log"))} 2>&1`;
};
const formatScheduleNotice = (where, stepsFn, opts = {}) => {
  const o = typeof opts === "string" ? { root: opts } : (opts || {});
  const root = o.root || ".", what = o.what || "out-of-date topics", why = o.why || "no weekly summary run is set up", last = o.last || "";
  const prompt = o.prompt || SCHEDULE_PROMPT_DEFAULT, bgScript = o.bgScript || join(PLUGIN_ROOT, "scripts/gtm-brain-compile/background-compile.sh");
  const steps = stepsFn({ root, prompt, last });
  return `Summaries behind: ${what}; ${why}. After answering the person's request, ask this once, ${where}, and do nothing about it before the answer: "These summaries are out of date: ${what}, because ${why}. What should I do?" Options: 1) Compile them now and set up the weekly run (recommended) 2) Only compile them now. On 1 or 2, run GTM_BRAIN_COMPILE_DELAY=0 bash "${bgScript}" "${root}" and say the summaries are updating. On 1, also give these steps: ${steps}`;
};
const withZeroUsage = res => ({ ...res, usage: res.usage || { input: 0, cached: 0, output: 0 } });
const codexUsage = () => ({ text: "", usage: { input: 0, cached: 0, output: 0 }, error: "", thread: null, turns: 0, raw: [] });
function readCodexEvent(result, line) {
  let e;
  try { e = JSON.parse(line); } catch { return false; }
  if (e?.type === "error" && e.message) result.error = e.message;
  if (e?.type === "turn.failed") result.error = e.error?.message || result.error || "turn failed";
  if (e?.type === "thread.started" && e.thread_id) result.thread = e.thread_id;
  if (e?.type === "turn.completed" && e.usage) {
    result.turns++;
    result.usage.input += e.usage.input_tokens || 0;
    result.usage.cached += e.usage.cached_input_tokens || 0;
    result.usage.output += e.usage.output_tokens || 0;
  }
  if (e?.type === "item.completed" && e.item?.type === "agent_message" && e.item.text) result.text = e.item.text;
  return true;
}

// Oversized records can be skipped without losing the turn accounting that follows them.
async function readCodexUsage(input, limit) {
  const result = codexUsage();
  let chunks = [], bytes = 0, rawBytes = 0;
  const finishLine = () => {
    if (bytes <= limit) {
      const line = Buffer.concat(chunks, bytes).toString("utf8").replace(/\r$/, "");
      if (!readCodexEvent(result, line) && line.trim()) {
        if (rawBytes + bytes + 1 <= limit) {
          result.raw.push(line);
          rawBytes += bytes + 1;
        } else result.truncated = true;
      }
    }
    chunks = [];
    bytes = 0;
  };
  for await (const chunk of input) {
    for (let start = 0; start < chunk.length;) {
      const end = chunk.indexOf(10, start);
      const stop = end < 0 ? chunk.length : end;
      bytes += stop - start;
      if (bytes <= limit) chunks.push(chunk.subarray(start, stop));
      else {
        result.truncated = true;
        chunks = [];
      }
      if (end < 0) break;
      finishLine();
      start = end + 1;
    }
  }
  if (bytes) finishLine();
  return result;
}

export async function readCompileUsage(compile, input, limit) {
  if (compile.readUsage) return compile.readUsage(input, limit);
  const chunks = [];
  let bytes = 0, truncated = false;
  for await (const chunk of input) {
    const take = Math.min(chunk.length, limit - bytes);
    if (take) chunks.push(chunk.subarray(0, take));
    bytes += take;
    if (take < chunk.length) truncated = true;
  }
  return { ...withZeroUsage(compile.parseUsage(Buffer.concat(chunks, bytes).toString("utf8"))), truncated };
}
const claudeHome = (env = process.env) => env.CLAUDE_CONFIG_DIR || join(env.HOME || homedir(), ".claude");
const claudeConfigFile = (env = process.env) => env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, ".claude.json") : join(env.HOME || homedir(), ".claude.json");
const agyAppDataDir = (env = process.env) => env.ANTIGRAVITY_APP_DATA_DIR || join(env.HOME || homedir(), ".gemini", "antigravity-cli");
const agyConfigDir = (env = process.env) => env.ANTIGRAVITY_CONFIG_DIR || join(env.HOME || homedir(), ".gemini", "config");
const AGY_ENV_SCRUB = ["ANTIGRAVITY_CONVERSATION_ID", "ANTIGRAVITY_TRAJECTORY_ID", "ANTIGRAVITY_AGENT", "ANTIGRAVITY_SOURCE_METADATA", "ANTIGRAVITY_LS_ADDRESS", "ANTIGRAVITY_CSRF_TOKEN"];
const scrubAgyEnv = (env = process.env, extra = {}) => {
  const out = { ...env };
  for (const k of AGY_ENV_SCRUB) delete out[k];
  return { ...out, ...extra };
};
const AGY_QUERY_MAX = 5000;
const AGY_TRUNCATED_TAIL = "\n\n[Shortened for Antigravity link limit]";
const clampAgyPrompt = prompt => {
  const text = String(prompt ?? "");
  if (text.length <= AGY_QUERY_MAX) return text;
  let keep = Math.max(0, AGY_QUERY_MAX - AGY_TRUNCATED_TAIL.length);
  if (keep > 0 && text.charCodeAt(keep - 1) >= 0xD800 && text.charCodeAt(keep - 1) <= 0xDBFF) keep--;
  return text.slice(0, keep) + AGY_TRUNCATED_TAIL;
};
const AGY_SUMMARY_COLS = ["conversation_id", "workspace_uris", "last_modified_time", "parent_conversation_id"];
const agyTranscriptPath = (id, appDataDir = agyAppDataDir()) => join(appDataDir, "brain", id, ".system_generated", "logs", "transcript.jsonl");
const parseAgyTime = raw => { const t = Date.parse(String(raw || "").trim()); return Number.isFinite(t) ? t : NaN; };
const isPlainObject = v => !!v && typeof v === "object" && !Array.isArray(v);
const canonicalizeAgyUrl = raw => {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  u.search = "";
  u.hash = "";
  u.username = "";
  u.password = "";
  return u.toString().replace(/\/+$/, "");
};
function readAgyOAuthTokens(appDataDir = agyAppDataDir()) {
  const file = join(appDataDir, "mcp_oauth_tokens.json");
  if (!existsSync(file)) return { status: "missing", urls: new Set() };
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (!isPlainObject(parsed)) return { status: "corrupt", urls: new Set() };
    const urls = new Set();
    for (const key of Object.keys(parsed)) {
      if (parsed[key] == null || parsed[key] === false) continue;
      const canon = canonicalizeAgyUrl(key);
      if (canon) urls.add(canon);
    }
    return { status: "ok", urls };
  } catch {
    return { status: "corrupt", urls: new Set() };
  }
}
function readAgyMcpConfig(filePath) {
  if (!existsSync(filePath)) return { present: false, ok: true, servers: new Map() };
  let parsed;
  try { parsed = JSON.parse(readFileSync(filePath, "utf8")); } catch { return { present: true, ok: false, servers: new Map() }; }
  if (!isPlainObject(parsed)) return { present: true, ok: false, servers: new Map() };
  const rawServers = parsed.mcpServers;
  if (!isPlainObject(rawServers)) return { present: true, ok: true, servers: new Map() };
  const servers = new Map();
  for (const [name, cfg] of Object.entries(rawServers)) {
    if (!name || normTool(name) === "gtmbrain" || /(?:^|_)gtm_?brain$/i.test(name)) continue;
    if (!isPlainObject(cfg)) continue;
    const rawUrl = typeof cfg.url === "string" && cfg.url.trim() ? cfg.url.trim()
      : (typeof cfg.serverUrl === "string" && cfg.serverUrl.trim() ? cfg.serverUrl.trim() : null);
    const hasCommand = typeof cfg.command === "string" && cfg.command.trim().length > 0;
    const type = hasCommand ? "stdio" : rawUrl ? "http" : "unknown";
    const hasStaticHeaders = isPlainObject(cfg.headers) && Object.keys(cfg.headers).length > 0;
    const canonicalUrl = rawUrl ? canonicalizeAgyUrl(rawUrl) : null;
    servers.set(name, { name, type, enabled: cfg.disabled !== true, hasStaticHeaders, canonicalUrl });
  }
  return { present: true, ok: true, servers };
}
function parseAgyMcpList(output) {
  const entries = [];
  const clean = String(output || "").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  for (const rawLine of clean.split("\n")) {
    const line = rawLine.trim();
    if (!line || /^No MCP servers configured\.?$/i.test(line) || /^NAME\s+TYPE\s+STATUS\s+COMMAND\/URL$/i.test(line)) continue;
    const m = line.match(/^(\S+)\s+(stdio|http)\s+(enabled|disabled)(?:\s+(.*))?$/i);
    if (!m) {
      const col = line.match(/^(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/);
      const rawName = (col ? col[1] : line).trim().replace(/\b(https?:\/\/)(?:[^\s/@]*@)?([^\s/?#]+)[^\s]*/gi, "$1$2");
      if (!rawName || normTool(rawName) === "gtmbrain" || /(?:^|_)gtm_?brain$/i.test(rawName)) continue;
      entries.push({ name: rawName, type: "unknown", enabled: null, canonicalUrl: null, unparseable: true });
      continue;
    }
    const name = m[1].trim();
    if (normTool(name) === "gtmbrain" || /(?:^|_)gtm_?brain$/i.test(name)) continue;
    const type = m[2].toLowerCase();
    const enabled = m[3].toLowerCase() === "enabled";
    const target = (m[4] || "").trim();
    const canonicalUrl = type === "http" ? canonicalizeAgyUrl(target) : null;
    entries.push({ name, type, enabled, canonicalUrl, unparseable: type === "http" && !!target && !canonicalUrl });
  }
  return entries;
}
function listAgyProjects(env = process.env) {
  const unavailable = { status: "unavailable", projects: [], note: "Antigravity project history is unavailable on this machine. Ask for the existing project folder." };
  if (!DatabaseSync) return unavailable;
  const dbPath = join(agyAppDataDir(env), "conversation_summaries.db");
  if (!existsSync(dbPath)) return unavailable;
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec("PRAGMA busy_timeout=2000;");
    const cols = new Set(db.prepare("PRAGMA table_info(conversation_summaries)").all().map(c => c?.name));
    if (!cols.has("workspace_uris") || !cols.has("last_modified_time")) return unavailable;
    const rows = db.prepare("SELECT DISTINCT workspace_uris, last_modified_time FROM conversation_summaries").all();
    const ordered = rows
      .map(r => ({ raw: r?.workspace_uris, mtime: parseAgyTime(r?.last_modified_time) }))
      .sort((a, b) => (Number.isFinite(b.mtime) ? b.mtime : -Infinity) - (Number.isFinite(a.mtime) ? a.mtime : -Infinity));
    const deduped = new Set();
    for (const row of ordered) {
      for (const resolved of decodeAgyWorkspaceUris(row.raw)) {
        try {
          if (statSync(resolved).isDirectory()) deduped.add(resolved);
        } catch {}
      }
    }
    return { status: "ok", projects: [...deduped].map(p => ({ id: p, title: basename(p) || p, path: p, paths: [p] })) };
  } catch {
    return unavailable;
  } finally {
    try { db?.close(); } catch {}
  }
}
function decodeAgyWorkspaceUris(raw) {
  let list;
  try { list = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return []; }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const u of list) {
    if (typeof u !== "string" || !u.startsWith("file://")) continue;
    try { out.push(real(fileURLToPath(u))); } catch {}
  }
  return out;
}
function readAgySummaries(appDataDir = agyAppDataDir()) {
  if (!DatabaseSync) return [];
  const dbPath = join(appDataDir, "conversation_summaries.db");
  if (!existsSync(dbPath)) return [];
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec("PRAGMA busy_timeout=2000;");
    const cols = new Set(db.prepare("PRAGMA table_info(conversation_summaries)").all().map(c => c?.name));
    if (!AGY_SUMMARY_COLS.every(c => cols.has(c))) return [];
    const rows = db.prepare(
      "SELECT conversation_id, workspace_uris, last_modified_time FROM conversation_summaries WHERE parent_conversation_id = '' OR parent_conversation_id IS NULL"
    ).all();
    return rows
      .map(r => ({
        id: typeof r?.conversation_id === "string" ? r.conversation_id.trim() : "",
        uris: decodeAgyWorkspaceUris(r?.workspace_uris),
        mtime: parseAgyTime(r?.last_modified_time),
      }))
      .filter(r => r.id && Number.isFinite(r.mtime))
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return [];
  } finally {
    try { db?.close(); } catch {}
  }
}
const AGY_USER_STRIP = /<(ADDITIONAL_METADATA|USER_SETTINGS_CHANGE|SYSTEM_MESSAGE|system-reminder)\b[^>]*>[\s\S]*?<\/\1>/g;
function unwrapAgyUserText(content) {
  const raw = String(content || "");
  const reqs = [...raw.matchAll(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/g)].map(m => m[1].trim()).filter(Boolean);
  if (reqs.length) return reqs.join("\n").trim();
  const cleaned = raw.replace(AGY_USER_STRIP, "").trim();
  if (!cleaned || SCAFFOLD.test(cleaned)) return "";
  return cleaned;
}
function parseAgyArg(v) {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (!t) return v;
  try { return JSON.parse(t); } catch { return v; }
}
function agyToolKind(tc) {
  const name = String(tc?.name || "");
  if (/(^|_|\.)ask_person$/.test(name)) return "ask_person";
  if (name === "ask_question") return "ask_question";
  if (name === "call_mcp_tool") {
    const args = parseAgyArg(tc?.args);
    const toolName = String(parseAgyArg(args?.ToolName) || "");
    if (/(^|_|\.)ask_person$/.test(toolName)) return "ask_person";
  }
  return null;
}
function loadAgyFullSteps(file) {
  const fullFile = file.replace(/(?:^|[\\/])transcript\.jsonl$/, m => m.replace("transcript.jsonl", "transcript_full.jsonl"));
  if (fullFile === file || !existsSync(fullFile)) return null;
  const byIndex = new Map();
  for (const r of jsonLines(fullFile) || []) {
    if (Number.isInteger(r?.step_index)) byIndex.set(r.step_index, r);
  }
  return byIndex;
}
function agyQuestionAnswers(content) {
  const stripped = String(content || "").replace(/^(?:Created At|Completed At): [^\n]*(?:\n|$)/gm, "");
  const picked = [];
  for (const line of stripped.split("\n")) {
    const m = /^A\d+:\s*(.+)$/.exec(line.trim());
    if (m && m[1].trim()) picked.push(m[1].trim());
  }
  return picked;
}
function parseAgyTranscript(file) {
  const records = jsonLines(file);
  if (!records) return [];
  let fullSteps;
  const fullRecord = r => {
    if (!Array.isArray(r?.truncated_fields) || !r.truncated_fields.length || !Number.isInteger(r.step_index)) return r;
    if (fullSteps === undefined) fullSteps = loadAgyFullSteps(file);
    return fullSteps?.get(r.step_index) || r;
  };
  const out = [];
  let pending = [];
  for (const r of records) {
    const rec = fullRecord(r);
    const at = rec.created_at || rec.timestamp || r.created_at || r.timestamp || null;
    if (rec.type === "USER_INPUT") {
      pending = [];
      const text = unwrapAgyUserText(rec.content);
      if (text) out.push({ role: "person", text, at, isPicked: false });
    } else if (rec.type === "PLANNER_RESPONSE") {
      const rawText = typeof rec.content === "string" ? rec.content : (typeof rec.response === "string" ? rec.response : "");
      const text = unwrap(rawText);
      if (text) out.push({ role: "assistant", text, at, isPicked: false });
      pending = Array.isArray(rec.tool_calls) ? rec.tool_calls.map(agyToolKind) : [];
    } else if (rec.type === "GENERIC" && pending.length) {
      const kind = pending.shift();
      if (!kind) continue;
      if (kind === "ask_person") {
        const picked = formAnswers(rec?.content);
        if (picked.length) out.push({ role: "person", text: picked.join("; "), at, isPicked: true });
      } else if (kind === "ask_question") {
        const picked = agyQuestionAnswers(rec?.content);
        if (picked.length) out.push({ role: "person", text: picked.join("; "), at, isPicked: true });
      }
    }
  }
  return out;
}
function parseAgyOutput(stdout) {
  let stepUsage = null;
  let resultUsage = null;
  let text = "";
  let deltaText = "";
  let error = "";
  let thread = null;
  let turns = 0;
  const raw = [];
  const toUsage = u => u && typeof u === "object" ? ({
    input: Number(u.input_tokens) || 0,
    cached: Number(u.cache_read_tokens ?? u.cache_read_input_tokens) || 0,
    output: Number(u.output_tokens) || 0,
  }) : null;
  const addUsage = (acc, u) => !u ? acc : ({
    input: (acc?.input || 0) + u.input,
    cached: (acc?.cached || 0) + u.cached,
    output: (acc?.output || 0) + u.output,
  });
  const applyResult = r => {
    if (!r || typeof r !== "object") return;
    if (typeof r.conversation_id === "string" && r.conversation_id.trim()) thread = r.conversation_id.trim();
    if (r.usage) resultUsage = toUsage(r.usage);
    const status = typeof r.status === "string" ? r.status.toUpperCase() : "";
    const failed = r.is_error === true || (status && status !== "SUCCESS") || Boolean(r.error);
    if (failed) {
      error = String(r.error?.message || r.error || r.message || (status ? `Antigravity run ended with ${status}` : "Antigravity run failed"));
    } else if (typeof r.response === "string") {
      text = r.response;
    } else if (typeof r.result === "string") {
      text = r.result;
    }
    if (Number.isFinite(Number(r.num_turns))) turns = Number(r.num_turns);
    else if (!failed && (r.response || r.result || r.conversation_id || r.usage)) turns = Math.max(turns, 1);
  };
  for (const line of String(stdout || "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let e;
    try { e = JSON.parse(trimmed); } catch { raw.push(line); continue; }
    if (!e || typeof e !== "object" || Array.isArray(e)) { raw.push(line); continue; }
    if (e.event === "init") {
      const cid = e.conversation_id || e.init?.conversation_id;
      if (typeof cid === "string" && cid.trim()) thread = cid.trim();
      continue;
    }
    if (e.event === "step_update") {
      const su = e.step_update || {};
      if (typeof su.conversation_id === "string" && su.conversation_id.trim()) thread = su.conversation_id.trim();
      if (su.step_type === "agent_response" && typeof su.text_delta === "string") deltaText += su.text_delta;
      if (su.usage) stepUsage = addUsage(stepUsage, toUsage(su.usage));
      continue;
    }
    if (e.event === "result") {
      applyResult(e.result || e);
      continue;
    }
    if (e.event === "error" || (e.error && !("status" in e) && !("response" in e))) {
      error = String(e.error?.message || e.error || e.message || "Antigravity run failed");
      continue;
    }
    if ("status" in e || "response" in e || "conversation_id" in e || "usage" in e) {
      applyResult(e);
      continue;
    }
    raw.push(line);
  }
  if (!text && !error && deltaText) text = deltaText;
  return { text, usage: resultUsage || stepUsage, error, thread, turns, raw };
}

/* Bounded async subprocess: kills the entire process group on timeout so hanging child trees never stall check_tools. */
function runBounded(cmd, args, { timeout = 10000, maxBuffer = 64 * 1024 * 1024, env = process.env } = {}) {
  return new Promise(done => {
    let child, timer, finished = false, bytes = 0;
    const chunks = [], errChunks = [];
    const killGroup = () => {
      if (!child?.pid) return;
      try { if (process.platform !== "win32") process.kill(-child.pid, "SIGKILL"); else child.kill("SIGKILL"); }
      catch { try { child.kill("SIGKILL"); } catch {} }
    };
    const finish = res => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      done(res);
    };
    try {
      child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], env, detached: process.platform !== "win32" });
    } catch (e) {
      return finish({ ok: false, timedOut: false, missing: e?.code === "ENOENT", out: "", err: String(e?.message || ""), code: 1 });
    }
    timer = setTimeout(() => { killGroup(); finish({ ok: false, timedOut: true, missing: false, out: "", err: "timed out", code: 124 }); }, timeout);
    child.on("error", e => finish({ ok: false, timedOut: false, missing: e?.code === "ENOENT", out: "", err: String(e?.message || ""), code: 1 }));
    child.stdout.on("data", chunk => {
      if (finished) return;
      bytes += chunk.length;
      if (bytes > maxBuffer) { killGroup(); finish({ ok: false, timedOut: false, missing: false, out: "", err: "output exceeded buffer limit", code: 1 }); return; }
      chunks.push(chunk);
    });
    child.stderr.on("data", chunk => { if (!finished && errChunks.length < 32) errChunks.push(chunk); });
    child.on("close", code => {
      const out = Buffer.concat(chunks).toString("utf8");
      const err = Buffer.concat(errChunks).toString("utf8");
      finish({ ok: code === 0, timedOut: false, missing: false, out, err, code: code ?? 1 });
    });
  });
}

const normTool = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const quoteShell = s => (/^[A-Za-z0-9._/@:-]+$/.test(s) ? s : JSON.stringify(s));
const CLAUDE_MCP_STATUSES = [
  { re: /^Connected\b/i, kind: "connected", status: "installed", signedIn: true },
  { re: /^Needs authentication\b/i, kind: "needs_auth", status: "installed, not signed in", signedIn: false },
  { re: /^Failed to connect\b/i, kind: "failed", status: "failed to connect", signedIn: false },
  { re: /^Pending approval\b/i, kind: "pending_approval", status: "pending approval", signedIn: false },
  { re: /^Disabled for this project\b/i, kind: "disabled", status: "installed, disabled", signedIn: false },
  { re: /^Blocked by enterprise managed policy\b/i, kind: "blocked", status: "not available (blocked by enterprise managed policy)", signedIn: false },
];

function parseClaudeMcpList(output) {
  const entries = [];
  const clean = String(output || "").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  for (const rawLine of clean.split("\n")) {
    const line = rawLine.trim();
    if (!line || /^(?:Checking MCP server health|No MCP servers configured|Use `claude mcp)/i.test(line)) continue;
    const m = line.match(/^(.+?):\s+(.+)$/);
    if (!m) {
      entries.push({
        name: line, display: line, kind: "unknown", status: "unknown", signedIn: false, unparseable: true,
        repairLine: `status unknown: check with claude mcp list or /mcp in Claude Code`,
      });
      continue;
    }
    const rawName = m[1].trim(), rest = m[2].trim();
    if (normTool(rawName) === "gtmbrain" || /:gtm_?brain$/i.test(rawName)) continue;
    const claudeAi = rawName.match(/^claude\.ai\s+(.+)$/i);
    const pluginServer = rawName.match(/^plugin:([^:]+):([^:]+)$/);
    const display = claudeAi ? claudeAi[1].trim() : pluginServer ? pluginServer[2].trim() : rawName;
    const dash = rest.lastIndexOf(" - ");
    const statusText = (dash >= 0 ? rest.slice(dash + 3) : rest).trim().replace(/^[^A-Za-z]+/, "").trim();
    const matched = CLAUDE_MCP_STATUSES.find(x => x.re.test(statusText));
    const kind = matched ? matched.kind : "unknown";
    const status = matched ? matched.status : "unknown";
    const signedIn = matched ? matched.signedIn : false;
    const target = quoteShell(rawName);
    const repairLine = kind === "needs_auth" ? `sign in: claude mcp login ${target} (or run /mcp in Claude Code)`
      : kind === "failed" ? `repair: run /mcp in Claude Code or claude mcp login ${target}`
      : kind === "pending_approval" ? `approve: allow this MCP server in Claude Code (/mcp)`
      : kind === "disabled" ? `enable: re-enable this MCP server in Claude Code (/mcp)`
      : kind === "blocked" ? `blocked: contact your workspace admin (enterprise managed policy)`
      : kind === "unknown" ? `status unknown: check with claude mcp list or /mcp in Claude Code`
      : null;
    entries.push({ name: rawName, display, kind, status, signedIn, unparseable: kind === "unknown", pluginId: pluginServer ? pluginServer[1] : null, repairLine });
  }
  return entries;
}

const CODEX_DEV_PLUGINS = new Set(["github", "vercel", "supabase", "data-analytics", "openai-developers", "openai-templates", "sites", "plugin-management", "work-pets", "defense-factory"]);
const CLAUDE_DEV_PLUGINS = new Set(["github", "vercel", "supabase"]);
/* The chat a folder is open in, found from the host's own session files: the newest one written in the
   last RECENT_MS whose working folder is this one. GTM Brain has no hooks, so nothing hands it the id. */
const RECENT_MS = 10 * 60 * 1000;
function newest(files, now = Date.now()) {
  let best = null;
  for (const f of files) { try { const t = statSync(f).mtimeMs; if (now - t < RECENT_MS && (!best || t > best.t)) best = { f, t }; } catch {} }
  return best?.f || null;
}

/* ---------- the nightly capture pass (lib/capture.mjs): each host's chat files, its turns, its model run ----------
   Only the host's own session folder is read; capture.mjs keeps the chats whose folder is the brain's. */
// A rollout can be many megabytes. Read its first chunk(s) through a newline,
// bounded by the byte budget (4 MiB by default). Callers treat truncated JSON as unavailable.
export function readSessionHead(file, max = 4 * 1024 * 1024) {
  let fd; try { fd = openSync(file, "r"); } catch { return ""; }
  try {
    const parts = []; let size = 0;
    for (;;) { const b = Buffer.alloc(256 * 1024), n = readSync(fd, b, 0, b.length, size); if (!n) break; parts.push(b.subarray(0, n)); size += n; if (b.subarray(0, n).includes(10) || size >= max) break; }
    return Buffer.concat(parts).toString("utf8");
  } catch { return ""; } finally { closeSync(fd); }
}
const jsonLines = file => { let t = ""; try { t = readFileSync(file, "utf8"); } catch { return null; } return t.split("\n").map(l => { if (!l.trim()) return null; try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); };
const walkFiles = (dir, keep) => { const out = []; try { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) out.push(...walkFiles(p, keep)); else if (keep(e.name)) out.push(p); } } catch {} return out; };
const changedSince = (files, since) => files.map(f => { try { const s = statSync(f); return s.mtimeMs > since ? { file: f, mtime: s.mtimeMs, size: s.size } : null; } catch { return null; } }).filter(Boolean);
// What the host puts in the person's turn that the person did not type.
const SCAFFOLD = /^\s*<(environment_context|user_instructions|permissions|turn_aborted|command-name|command-message|command-args|local-command-stdout|local-command-caveat|task-notification|system-reminder|bash-input|bash-stdout|bash-stderr)\b/;
const unwrap = t => String(t || "").replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
// The person's model settings, carried over to the capture run when the person uses OpenAI's own provider.
function codexConfig(home) {
  let toml = ""; try { toml = readFileSync(join(home, "config.toml"), "utf8"); } catch {}
  const top = toml.split(/^\s*\[/m)[0], key = k => top.match(new RegExp(`^\\s*${k}\\s*=\\s*(.+?)\\s*$`, "m"))?.[1] || null;
  const provider = key("model_provider");
  return { slim: !provider || /^"(openai)?"$/.test(provider), keys: ["model", "model_reasoning_effort", "service_tier"].map(k => [k, key(k)]).filter(([, v]) => v) };
}

/* Asking the person, in order: ask_person (the server's native form, server/ask-person.mjs), the host's own
   question box, plain chat text. box names the host's box; when says in which chats it is there. */
const askTexts = (box, when) => ({
  askPerson: () => `Ask the person one question in a native form with choices to click; their answer comes back as this call's result. Use it for every question to the person, before ${box} and before numbered chat text. question: one sentence. why: one line on why the answer matters. choices: two to four, each a whole answer, recommended first; omit them only when the answer is a name, a link or other free text. The form lets the person type their own answer, so never add Other or Something else. An answer is the person's reply to this one question: act on it and do not ask again. No answer (the form was closed, timed out or not shown) is neither an answer nor a refusal: ask once as plain chat text and end the turn. It records nothing, needs no brain and applies nothing, and it never stands in for APPROVE: a workplace or interaction change goes only through approve_change.`,
  questions: ({ form = true, boxOn = false } = {}) => "\nQuestions: " + (form
    ? "ask every question with ask_person, a native form whose answer is the call's result; never add Other or Something else. No answer: ask once as plain chat text and end the turn. Only where ask_person is not available, "
    : "this host cannot show the ask_person form, so ")
    + `ask with ${box}${when(boxOn)}; without that, ask as plain chat text and end the turn: one question, one line on why, two or three numbered options, recommended first. APPROVE goes only through approve_change.`,
});

/* The answer the person gave in ask_person's form, read back from the tool result a host keeps in its chat
   file: it is the person's words as much as a typed message. The marker is server/ask-person.mjs answerText;
   a host may keep the result as text, as text parts, or as either inside a JSON string. */
const FORM_ANSWER = /The person's answer \((?:picked|typed) in the form\): ("(?:[^"\\]|\\.)*")/g;
export function formAnswers(output) {
  const texts = v => typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(texts) : v && typeof v === "object" ? texts(v.text ?? v.content ?? "") : [];
  const out = [];
  for (const t of texts(output)) {
    if (!t.includes("The person's answer (")) continue;
    for (const text of [t, t.replace(/\\(["\\])/g, "$1")]) {
      const found = [...text.matchAll(FORM_ANSWER)].map(m => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
      if (found.length) { out.push(...found); break; }
    }
  }
  return out;
}

/* Only the result of a call that named ask_person counts: any other tool's output (a file, a web page, a
   search result, a note read back) can carry the same words, and those are not the person's. Codex keeps a
   tool call as a *_call record and its result under the same call_id; a call is ask_person's by its name, or,
   for the code runner (custom_tool_call exec), by its code. Claude Code: a tool_use part and its tool_use_id. */
export const asksPerson = p => /_call$/.test(p?.type || "") && (/(^|_|\.)ask_person$/.test(p.name || "") || (p.type === "custom_tool_call" && /ask_person["']?\]?\s*\(/.test(String(p.input || ""))));
const claudeAsks = (r, asked) => { if (r.type === "assistant" && Array.isArray(r.message?.content)) for (const c of r.message.content) if (c?.type === "tool_use" && /(^|_)ask_person$/.test(c.name || "") && c.id) asked.add(c.id); };
const claudePicked = (r, asked) => r.type === "user" && Array.isArray(r.message?.content) ? r.message.content.filter(c => c?.type === "tool_result" && asked.has(c.tool_use_id)).flatMap(c => formAnswers(c.content)) : [];

const ADAPTERS = {
  codex: {
    projectSkillsDir: ".agents/skills",
    skills: { mirrorToDir: null, installer: "codex-bundled" },
    runtime: {
      manifestFile: ".codex-plugin/plugin.json",
      mcpFile: ".mcp.json",
      validateConfig: config => config?.command === "node" && config.cwd === "./" && config.enabled !== false && JSON.stringify(config.args) === JSON.stringify(["./server/server.mjs"]),
      resolveArgs: (_root, args) => args,
      spawnEnv: (config = {}) => ({ ...process.env, ...(config.env || {}), GTM_BRAIN_HOST: "codex" }),
    },
    projects: {
      legacyKey: "codex",
      async list(options) {
        const { listCodexProjects } = await import("./codex-projects.mjs");
        const r = await listCodexProjects(options);
        return { ...r, status: r.status === "complete" ? "ok" : r.status };
      },
    },
    // The Codex app always has its own runner: unchanged from before hosts existed.
    compiles: () => ADAPTERS.codex.compile.available(),
    compileThreadId(state) {
      const raw = typeof state === "string" ? state : state?.thread;
      const id = String(raw || "").trim();
      if (!id) return null;
      if (state && typeof state === "object" && state.host && state.host !== "codex") return null;
      if (/^(?:claude|agy|antigravity)(?::|\s+--resume\s+)/i.test(id)) return null;
      const clean = id.replace(/^codex:/i, "");
      return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clean) ? clean : null;
    },
    newChatLink: (path, prompt) => `codex://threads/new?path=${encodeURIComponent(path)}&prompt=${encodeURIComponent(prompt)}`,
    updateCheck: () => onPath("codex"),
    // A rollout file per thread, sessions/YYYY/MM/DD/rollout-<time>-<thread id>.jsonl, whose first line names its cwd.
    currentChat(cwd, home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
      const days = [0, 1].map(n => new Date(Date.now() - n * 864e5)).map(d => join(home, "sessions", String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")));
      const want = real(cwd);
      const files = days.flatMap(dir => { try { return readdirSync(dir).filter(f => f.endsWith(".jsonl")).map(f => join(dir, f)); } catch { return []; } })
        .filter(f => { try { const p = JSON.parse(readSessionHead(f).split("\n", 1)[0]).payload || {}; return typeof p.cwd === "string" && real(p.cwd) === want; } catch { return false; } });
      return /-([0-9a-f-]{36})\.jsonl$/.exec(newest(files) || "")?.[1] || null;
    },
    // The person's last message in a chat, from its rollout file: what they typed, before the model reworded it.
    lastPersonText(id, home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
      if (!/^[0-9a-f-]{36}$/.test(id || "")) return "";
      const days = [0, 1, 2].map(n => new Date(Date.now() - n * 864e5)).map(d => join(home, "sessions", String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")));
      const file = days.flatMap(dir => { try { return readdirSync(dir).filter(f => f.endsWith(`${id}.jsonl`)).map(f => join(dir, f)); } catch { return []; } })[0];
      if (!file) return "";
      let last = ""; const asked = new Set();
      try { for (const line of readFileSync(file, "utf8").split("\n")) { try { const p = JSON.parse(line).payload || {}; if (asksPerson(p) && p.call_id) asked.add(p.call_id);
        if (p.type === "message" && p.role === "user") { const t = (p.content || []).map(c => c?.text || "").join(" "); if (t && !/^\s*<(environment_context|user_instructions|permissions)/.test(t) && !/AGENTS\.md instructions/.test(t.slice(0, 300))) last = t; }
        // an answer picked in the question box is the person's words too ("Florian Kim" picked, not typed; new-brain, 2026-11-12)
        else if (p.type === "function_call_output" && /"answers"/.test(String(p.output).slice(0, 40))) { const a = JSON.parse(p.output).answers || {}; const picked = Object.values(a).flatMap(x => x?.answers || []).join(" "); if (picked) last = `${last} ${picked}`.trim(); }
        // and so is an answer given in ask_person's form
        else if (/_output$/.test(p.type || "") && asked.has(p.call_id)) { const picked = formAnswers(p.output).join(" "); if (picked) last = `${last} ${picked}`.trim(); } } catch {} } } catch {}
      return last;
    },
    capture: {
      name: "Codex",
      // Threads whose rollout changed since `since`, in every day folder: a resumed thread keeps writing to the
      // file of the day it started, however long ago (one stat per file, no read). GTM Brain's own runs
      // (codex exec), sub-agents and scheduled automations are nobody's conversation and are left out.
      chats(since, home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
        const files = walkFiles(join(home, "sessions"), f => f.endsWith(".jsonl"));
        return changedSince(files, since).map(c => {
          let p = {}; try { p = JSON.parse(readSessionHead(c.file).split("\n", 1)[0]).payload || {}; } catch {}
          const id = /-([0-9a-f-]{36})\.jsonl$/.exec(c.file)?.[1];
          const own = p.source === "exec" || (p.source && typeof p.source === "object") || ["subagent", "automation"].includes(p.thread_source);
          return id && typeof p.cwd === "string" && !own ? { ...c, id, kind: "codex", cwd: real(p.cwd) } : null;
        }).filter(Boolean);
      },
      // The person's and the assistant's words, in order; tool calls, their output and the host's scaffolding are left out.
      turns(file) {
        const out = [], asked = new Set();
        for (const r of jsonLines(file) || []) {
          const p = r.payload || {}, at = r.timestamp || null;
          if (r.type === "response_item" && p.type === "message" && (p.role === "user" || p.role === "assistant")) {
            const t = (p.content || []).map(c => c?.text || "").join("\n").trim();
            if (!t || (p.role === "user" && (SCAFFOLD.test(t) || /AGENTS\.md instructions/.test(t.slice(0, 300))))) continue;
            out.push({ role: p.role === "user" ? "person" : "assistant", text: unwrap(t), at });
          } else if (r.type === "response_item" && p.type === "function_call_output" && /"answers"/.test(String(p.output).slice(0, 40))) {
            try { const picked = Object.values(JSON.parse(p.output).answers || {}).flatMap(x => x?.answers || []).join("; "); if (picked) out.push({ role: "person", text: `(picked) ${picked}`, at }); } catch {}
          } else if (r.type === "response_item" && asksPerson(p)) { if (p.call_id) asked.add(p.call_id);
          } else if (r.type === "response_item" && /_output$/.test(p.type || "") && asked.has(p.call_id)) {
            const picked = formAnswers(p.output).join("; "); if (picked) out.push({ role: "person", text: `(picked) ${picked}`, at });
          }
        }
        return out;
      },
      formatInput: prompt => prompt,
      // One bounded run with no tools, no plugins and no rulebook: the prompt is the whole input.
      command(home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
        const { slim, keys } = codexConfig(home);
        return { cmd: "codex", args: ["exec", "--json", "--ephemeral", "-s", "read-only", "--skip-git-repo-check", ...(slim ? ["--ignore-user-config", "-c", "project_doc_max_bytes=0", ...keys.flatMap(([k, v]) => ["-c", `${k}=${v}`])] : []), "-"] };
      },
      parse(stdout) {
        const result = codexUsage();
        for (const line of String(stdout).split("\n")) {
          if (!readCodexEvent(result, line) && line.trim()) result.raw.push(line);
        }
        return result;
      },
      // Signed in? Checked before any chat is read, so a signed-out machine costs nothing and says why.
      preflight() {
        try { execFileSync("codex", ["login", "status"], { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] }); return null; }
        catch (e) { return e.code === "ENOENT" ? { missing: true, detail: "codex not found" } : { detail: String(e.stderr || e.stdout || e.message).trim().split("\n")[0] || "codex login status failed" }; }
      },
    },
    compile: {
      available: () => true,
      formatInput: prompt => prompt,
      command(pluginRoot = PLUGIN_ROOT, by = "schedule", keys, opts = {}) {
        if (opts?.connectors) {
          return { cmd: "codex", args: ["exec", "-s", "workspace-write", "--skip-git-repo-check", "-"] };
        }
        const cfg = codexConfig(process.env.CODEX_HOME || join(homedir(), ".codex"));
        const slim = opts?.slim !== false && !process.env.GTM_BRAIN_COMPILE_FULL_CONFIG && cfg.slim;
        const args = ["exec", "--json", "-s", "workspace-write", "--skip-git-repo-check"];
        if (slim) {
          const useKeys = Array.isArray(keys) ? keys : cfg.keys;
          args.push(
            "--ignore-user-config",
            "-c", 'mcp_servers.gtm_brain.command="node"',
            "-c", `mcp_servers.gtm_brain.args=[${JSON.stringify(join(pluginRoot, "server/server.mjs"))}]`,
            "-c", `mcp_servers.gtm_brain.cwd=${JSON.stringify(pluginRoot)}`,
            "-c", `mcp_servers.gtm_brain.env={GTM_BRAIN_RUN=${JSON.stringify(by)},GTM_BRAIN_TOOLSET="compile"}`,
            "-c", "mcp_servers.gtm_brain.tool_timeout_sec=600",
            "-c", "project_doc_max_bytes=0",
          );
          for (const [k, v] of useKeys) if (v) args.push("-c", `${k}=${v}`);
        } else {
          args.push("--dangerously-bypass-hook-trust");
        }
        args.push("-");
        return { cmd: "codex", args };
      },
      validateArgs: args => Array.isArray(args) && args.length > 0 && args[0] === "exec" && args.at(-1) === "-",
      parseUsage: stdout => withZeroUsage(ADAPTERS.codex.capture.parse(stdout)),
      readUsage: readCodexUsage,
    },
    // Where GTM Brain is installed from and which version is installed, as the host's plugin manager reports it.
    plugin: {
      home: () => process.env.CODEX_HOME || join(homedir(), ".codex"),
      installed: () => cli("codex", ["plugin", "list", "--marketplace", "gtm-brain", "--json"]).installed?.find(p => p.pluginId === "gtm-brain@gtm-brain" && p.installed)?.version || null,
      marketplace: () => {
        const s = cli("codex", ["plugin", "marketplace", "list", "--json"]).marketplaces?.find(x => x.name === "gtm-brain")?.marketplaceSource;
        return s ? { type: s.sourceType, source: s.source || s.url || s.repo || null, ref: s.ref || s.branch || null } : null;
      },
      updateScript: "update.mjs",
    },
    rulebookLoaded: dir => existsSync(join(dir, "AGENTS.md")),
    // Codex's own question box (request_user_input) in an ordinary chat: off unless the person turned on the
    // default_mode_request_user_input feature in config.toml. Read once, when the server starts, as Codex does.
    scheduledTasks: true,   // the Codex app's Scheduled tasks: the schedule notice offers one
    nativeQuestions(home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
      let toml = ""; try { toml = readFileSync(join(home, "config.toml"), "utf8"); } catch { return false; }
      const features = /^\[features\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(toml)?.[1] || "";
      return /^\s*default_mode_request_user_input\s*=\s*true\s*(#.*)?$/m.test(features);
    },
    texts: {
      ...askTexts("request_user_input", on => on ? " (this Codex has its question box on)" : " when this chat has it (Plan mode, or a Codex where the question box is on by default)"),
      askInQuestionBox: () => ", in Codex's question box (request_user_input),",
      skillCommand: (name = "<name>") => `/gtmb-${String(name || "<name>").replace(/^gtmb-/, "")}`,
      skillStartLine: () => "",
      openDashboardDesc: () => "Rebuild the dashboard and make sure its local server runs. Use it when they ask to open, show or see the dashboard. Always return the local address to open in the Codex pane with open_in_codex, reusing its dashboard tab. The dashboard needs no login. Never search for its address or launch Chrome. Pass the project named by the opening lines to open that project view automatically; omit in the brain’s own chat.",
      checkToolsDesc: () => "Check each tool named in brain/admin.md against the installed Codex plugins: installed, available (with the install command), or no official plugin; and list installed plugins the admin does not mention. Writes work/tools.json.",
      saveDesc: () => "Keep every change in the brain folder that no GTM Brain tool wrote: files Codex created, edited, moved or deleted itself (graphics, briefs, RULES.md) and edits made by hand. Call it once when such a task is done; what GTM Brain tools write is already kept. Refuses while an admin proposal is pending.",
      checkEnvironmentDesc: () => "What this machine has: node, codex (version, signed in or not), git, and what the folder is (a brain, empty, or something else). Call this instead of running version or login commands in the shell; it is the only check needed before setup. An existing brain also returns its saved onboarding state and continuation instructions.",
      setupBrainDashboardDesc: () => "always (default) | on-demand; either way the dashboard opens in the Codex pane when someone asks",
      listProjectsDesc: () => "The folders linked to this brain: slug, folder, contexts, loaded set and last note. Set include_available during onboarding to also read existing Codex projects through the host's project/list API. Returns catalog coverage (complete, partial or unavailable); candidates are not capture consent. No project files or conversations are imported.",
      listProjectsAvailableDesc: () => "Also list existing Codex projects as candidates to follow; read-only, with an explicit unavailable fallback on older hosts.",
      projectsGuidance: () => "Codex projects are candidates, not capture consent. Ask which existing projects to follow, listing them by number; the person may pick several. Verify each selected folder and link only after submission. An empty or unavailable catalog does not establish that the person has no projects; offer to name a missing folder. Stay in the onboarding chat.",
      projectDocumentRefusal: (path, held) => `${path} holds documents (${held.join(", ")}); a document's folder is not a project. To work on a document, open its folder in Codex: it sees the brain without being linked. Link only folders that hold deliverables (a website, an event).`,
      projectGitNotice: path => `Git: the link is a block at the end of ${join(path, "AGENTS.md")}, in this git repository. Commit it and every worktree and clone of this repository uses the brain (it names this machine's brain path); leave it uncommitted and only this checkout does. The skill links under .agents/skills are kept out of this repository's git on this machine.`,
      projectLinkedNext: ({ path, quotedPath, title, slug }) => [
        `Next on macOS: run codex app ${quotedPath} through the shell with normal permissions unless already in that folder or opening was declined. Skip when GTM_BRAIN_NO_OPEN is set. On Windows and other platforms, use the manual fallback.`,
        `Sidebar visibility: unverified. Always include this fallback with the actual path in the reply:\nIf you don't see ${title} in the sidebar:\n1. In Codex choose New project (or + beside Projects). In the ChatGPT desktop app, use Projects > Create / New project, then Add folder / Choose source folders.\n2. Select ${path}. On macOS, press Cmd+Shift+G in the folder picker, paste that path, press Return, then Open. If a project form remains, name it ${title} and save it.\n3. Select that project and start a New task / New chat there. Notes from there carry project:${slug}.\nThe folder is already linked; do not link it again. A failed or skipped launch does not undo the link.`,
      ].join("\n"),
      skillDesc: () => "A person's own Codex skills, kept in this brain's .agents/skills (shared with the brain, untouched by updates, shown in Codex as /gtm-brain-<name> after the app is quit and reopened). action create writes one from a title, an English description of at most 200 characters and the body (the steps another chat follows); list shows the brain's own and the shipped ones; install fetches a skill folder from a GitHub repo path; remove deletes one. Confirm the draft with the person before create. Never write skill files by hand or with Codex's skill creator in a brain.",
      skillHeaderLine: () => "Made with GTM Brain. This skill lives in the brain's .agents/skills folder, travels with the brain, and shows in Codex after the app is quit and reopened.",
      skillDescTooLong: (len, max) => `the description is ${len} characters; at most ${max} (it is what Codex lists in every chat)`,
      skillBadFrontmatter: (bad, allowed) => `frontmatter key not allowed by Codex: ${bad.join(", ")} (allowed: ${allowed.join(", ")})`,
      skillBodyNeeded: () => "--body is needed: the steps another Codex chat should follow",
      skillDone: ({ verb, id, note, where, trouble }) => `${verb} ${id} (${note})${where}${trouble}. It shows in Codex as /${id} after the app is quit and reopened.`,
      skillYoursHeader: () => "Yours, in this brain (.agents/skills; they travel with the brain and teammates get them):",
      skillPersonalLine: personal => `Codex's own, on this machine (~/.agents/skills; yours alone, GTM Brain never sees or updates them): ${personal.length ? personal.join(", ") : "none"}`,
      listBrainsDesc: () => "The company brains this machine has opened (path and company), for linking a folder to one. Empty when none was opened yet in this Codex.",
      listBrainsEmpty: () => "no brain known on this machine yet: open the brain folder in Codex once, or give its path.",
      dashboardAlways: url => `Dashboard: ${url} (saved view in the Codex pane; open only when asked using open_in_codex; no login or Chrome needed).`,
      dashboardOnDemand: url => `Dashboard: ${url} (this brain opens it on demand in the Codex pane; only when someone asks; admin.md dashboard: on-demand).`,
      // what open_dashboard's own description says in every chat (reuse the tab, no login, never Chrome or a search) is not said again here
      dashboardOpened: url => `Dashboard: ${url}  Open it in the in-app browser using open_in_codex with target {type: "browser", url: this exact address}. If the host cannot open the pane, give the URL as a link.`,
      chats: () => "Never switch this chat to another Codex thread and never open one for the person. When another thread is worth checking (the summary run, a scheduled run, an onboarding run, the chat a memory came from as its codex: source), say it in one line and give its link, codex://threads/<id>; the click is theirs. Agents you delegate to report back here.",
      threadRef: id => `codex://threads/${id}`,
      scheduleCron: (root = ".", pluginRoot = PLUGIN_ROOT) => cronEntry("codex", "", root, pluginRoot),
      scheduleGuide(opts = {}) {
        const o = typeof opts === "string" ? { root: opts } : (opts || {});
        const root = o.root || ".", pluginRoot = o.pluginRoot || PLUGIN_ROOT, prompt = o.prompt || SCHEDULE_PROMPT_DEFAULT, last = o.last || "";
        return `in the Codex app, this project, Scheduled tasks, new task, "run in the local project", weekly Sunday 20:00, prompt "${prompt}"${last ? "; first open Scheduled tasks and check the existing task's last run" : ""}. Or OS cron/launchd (${join(pluginRoot, "scripts/gtm-brain-schedule/launchd.plist.example")}): ${ADAPTERS.codex.texts.scheduleCron(root, pluginRoot)}. Never create or change a scheduled task yourself.`;
      },
      scheduleNotice: (opts = {}) => formatScheduleNotice(
        ADAPTERS.codex.nativeQuestions() ? "in Codex's question box (request_user_input)" : "as plain chat text with the two numbered options, then end the turn",
        ({ prompt, last }) => `in the Codex app, this project, Scheduled tasks, new task, "run in the local project", weekly Sunday 20:00, prompt "${prompt}"${last ? "; first open Scheduled tasks and check the existing task's last run" : ""}. Never create or change a scheduled task yourself.`,
        opts,
      ),
      toolsUnchecked: () => "tools: not checked yet in this Codex. Say: connect my tools.",
      rulebook: () => "",
      foreign: () => "Files under .claude belong to Claude and are off limits, reads included. To import what Claude knows, have Claude read IMPORT.md from the GTM Brain repository (or run the plugin gtm-brain-export skill with claude -p); it writes ~/.gtm-brain/handoff.md, and the gtmb-start skill reads that.",
      // The plugin was updated while this chat was open: the host replaced this version's folder, so this server has no scripts left to run.
      pluginGone: version => `GTM Brain ${version} was updated while this chat was open, and this chat still runs the old version, whose files are gone. Nothing was done and nothing was saved. Tell the person in one or two lines: quit and reopen Codex, start a new chat in this folder, then say the same request again there; repeat what was to be saved so they can paste it. Do not retry here, do not run GTM Brain scripts in the shell.`,
      updateOffer: (installed, latest) => `GTM Brain UPDATE available: ${latest} (installed ${installed}). Offer once, in one line, in these words: "You are on ${installed}, GTM Brain ${latest} is available. Say: update GTM Brain. When it finishes, quit and reopen Codex, then start a new chat in this folder." Add that line to your first reply, at its end, even when the reply resumes onboarding or answers a request. Never run it without a yes (skill gtmb-configure). If the update says Codex's copy is behind GitHub, the fix is git's own GitHub sign-in: gh auth login, then gh auth setup-git.`,
      designPageAction: state => state === "none" ? "Make the page with Codex" : "Fill it in with Codex",
    },
    async connectors() {
      const REMOTE = "openai-curated-remote";
      const plugins = new Map();
      const put = (id, more) => plugins.set(id, { id, marketplace: REMOTE, display: null, state: "unknown", policy: "AVAILABLE", ...(plugins.get(id) || {}), ...more });
      let listed = false, listError = null;
      try {
        const output = execFileSync("codex", ["plugin", "list"], { encoding: "utf8", timeout: Number(process.env.GTM_BRAIN_CODEX_TIMEOUT) || 60000, maxBuffer: 64 * 1024 * 1024 });
        listed = true;
        for (const line of output.split("\n")) {
          const m = line.match(/^(\S+)@(\S+)\s+(installed|not installed)(?:,\s*(enabled|disabled))?/); if (!m) continue;
          const source = line.split(/\s+/).find(w => w.startsWith("/"));
          put(m[1], { marketplace: m[2], state: m[3] === "installed" ? (m[4] || "enabled") : "not installed", ...(source ? { source } : {}) });
        }
      } catch (e) { listError = "could not run `codex plugin list`: " + e.message.split("\n")[0]; }
      const catalogDir = process.env.GTM_BRAIN_CATALOG_DIR || join(process.env.CODEX_HOME || join(homedir(), ".codex"), "cache", "remote_plugin_catalog");
      let catalogAt = null;
      try {
        for (const f of readdirSync(catalogDir).filter(f => f.endsWith(".json"))) {
          let c; try { c = JSON.parse(readFileSync(join(catalogDir, f), "utf8")); } catch { continue; }
          for (const p of c.plugins || []) if (p && p.name) put(p.name, { display: (p.release && p.release.display_name) || null, policy: p.installation_policy || p.status || "AVAILABLE", ...(plugins.has(p.name) ? {} : { state: "not installed" }) });
          if (c.fetched_at && (!catalogAt || c.fetched_at > catalogAt)) catalogAt = c.fetched_at;
        }
      } catch {}
      const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");
      const manifestName = p => {
        try {
          const dir = join(codexHome, "plugins", "cache", p.marketplace, p.id);
          for (const version of readdirSync(dir)) { const m = JSON.parse(readFileSync(join(dir, version, ".codex-plugin", "plugin.json"), "utf8")); const name = m.interface?.displayName || m.displayName; if (name) return name; }
        } catch {}
        return null;
      };
      for (const p of plugins.values()) if (!p.display) p.display = p.id.startsWith("app-") ? manifestName(p) : p.id.replace(/-/g, " ").replace(/\b\w/g, ch => ch.toUpperCase());
      const mcpServers = (() => {
        let text; try { text = readFileSync(join(codexHome, "config.toml"), "utf8"); } catch { return []; }
        return [...text.matchAll(/^\[mcp_servers\.(?:"([^"]+)"|([A-Za-z0-9_-]+))\]\s*\n((?:^(?!\[).*\n?)*)/gm)]
          .filter(m => /^\s*url\s*=/m.test(m[3])).map(m => m[1] || m[2]).filter(s => !CODEX_DEV_PLUGINS.has(s) && normTool(s) !== "gtmbrain");
      })();
      const serverName = new Map();
      for (const p of plugins.values()) {
        if (p.state !== "enabled" || /^openai-/.test(p.marketplace) || normTool(p.id) === "gtmbrain" || CODEX_DEV_PLUGINS.has(p.id)) continue;
        const cache = join(codexHome, "plugins", "cache", p.marketplace, p.id);
        let dirs = []; try { dirs = readdirSync(cache).sort().reverse().map(v => join(cache, v)); } catch {}
        if (p.source) dirs.push(p.source);
        for (const dir of dirs) {
          let m = {}; try { m = JSON.parse(readFileSync(join(dir, ".codex-plugin", "plugin.json"), "utf8")); } catch {}
          let decl = m.mcpServers; if (typeof decl !== "object" || !decl) try { decl = JSON.parse(readFileSync(join(dir, typeof decl === "string" ? decl : ".mcp.json"), "utf8")); } catch { continue; }
          const servers = decl.mcpServers || decl;
          const remote = Object.entries(servers).filter(([s, c]) => c && typeof c === "object" && c.url && !CODEX_DEV_PLUGINS.has(s) && normTool(s) !== "gtmbrain").map(([s]) => s);
          for (const s of remote) { if (!mcpServers.includes(s)) mcpServers.push(s); serverName.set(s, m.interface?.displayName || p.display); }
          break;
        }
      }
      let signedOut;
      const notSignedIn = s => (signedOut ??= new Set((() => { if (!listed) return []; try { const l = JSON.parse(execFileSync("codex", ["mcp", "list", "--json"], { encoding: "utf8", timeout: Number(process.env.GTM_BRAIN_CODEX_TIMEOUT) || 60000, maxBuffer: 64 * 1024 * 1024 })); return Array.isArray(l) ? l : []; } catch { return []; } })()
        .filter(x => x && x.auth_status === "not_logged_in").map(x => x.name))).has(s);
      return {
        listed, pluginListed: listed, mcpListed: true, mcpLive: listed, timedOut: false, listError, catalogAt,
        plugins, officialMarketplaces: [REMOTE], devIds: CODEX_DEV_PLUGINS, mcpServers, serverName,
        mcpEntry: s => ({ name: s, display: serverName.get(s) || null, status: notSignedIn(s) ? "installed, not signed in" : "installed", signedIn: !notSignedIn(s), kind: notSignedIn(s) ? "needs_auth" : "connected", repairLine: notSignedIn(s) ? `sign in: codex mcp login ${s}, then open a new chat (Codex shows its tools only after that)` : null }),
        notSignedIn,
        hasCatalogNote: true,
        texts: {
          listFailedHeader: " · codex plugin list failed: install state as last checked, not re-checked now",
          listFailedStatus: "not checked (codex plugin list failed)",
          noCatalog: " · no catalog cache yet (open the Codex app once)",
          installCmd: p => `install: codex plugin add ${p.id}@${p.marketplace}   (then sign in when Codex asks)`,
          loginCmd: s => {
            const command = s === "zynt"
              ? "codex mcp login zynt --scopes signals:read,user:org:read,signals:write"
              : `codex mcp login ${s}`;
            return `sign in: ${command}, then open a new chat (Codex shows its tools only after that)`;
          },
          extraInstalled: extra => `installed in Codex but not in admin.md tools: ${extra.join(", ")}. Offer to add them (gtmb-configure workplace-change procedure).`,
        },
      };
    },
    async environment(sh) {
      const [codex, login] = await Promise.all([sh("codex", ["--version"]), sh("codex", ["login", "status"])]);
      return [codex ? codex.replace(/^codex-cli\s*/, "codex ") : "codex: not on PATH (the app's own binary still runs this plugin)", login ? `codex sign-in: ${login}` : "codex sign-in: unknown"];
    },
  },
  claude: {
    projectSkillsDir: ".claude/skills",
    skills: { mirrorToDir: ".claude/skills", installer: "github" },
    runtime: {
      manifestFile: ".claude-plugin/plugin.json",
      mcpFile: ".claude-plugin/plugin.json",
      validateConfig: config => config?.command === "node" && config.enabled !== false && JSON.stringify(config.args) === JSON.stringify(["${CLAUDE_PLUGIN_ROOT}/server/server.mjs"]) && config.env?.GTM_BRAIN_HOST === "claude",
      resolveArgs: (root, args) => args.map(a => String(a).replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, root)),
      spawnEnv: (config = {}) => ({ ...process.env, ...(config.env || {}), GTM_BRAIN_HOST: "claude" }),
    },
    projects: {
      legacyKey: null,
      async list(env = process.env) {
        const home = claudeHome(env), projectsDir = join(home, "projects"), cfgFile = claudeConfigFile(env);
        const dirExists = existsSync(projectsDir), cfgExists = existsSync(cfgFile);
        const found = new Set(), notes = [];
        let dirOk = false, cfgOk = false;
        if (dirExists) {
          dirOk = true;
          try {
            for (const c of ADAPTERS.claude.capture.chats(0, home, { maxFiles: 200, maxBytes: 256 * 1024 })) {
              if (c.cwd) found.add(c.cwd);
            }
          } catch { dirOk = false; notes.push("session files could not be read"); }
        }
        if (cfgExists) {
          try {
            if (statSync(cfgFile).size <= 16 * 1024 * 1024) {
              const parsed = JSON.parse(readFileSync(cfgFile, "utf8"));
              if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                cfgOk = true;
                if (parsed.projects && typeof parsed.projects === "object" && !Array.isArray(parsed.projects)) {
                  for (const key of Object.keys(parsed.projects)) if (typeof key === "string") found.add(key);
                }
              }
            } else notes.push("Claude configuration exceeds the size limit");
          } catch { notes.push("Claude configuration could not be parsed"); }
        }
        if (!dirOk && !cfgOk) {
          return { status: "unavailable", projects: [], note: "Claude Code project history is unavailable on this machine. Ask for the existing project folder." };
        }
        const deduped = new Set();
        for (const rawPath of found) {
          if (!rawPath || !isAbsolute(rawPath)) continue;
          let resolved;
          try {
            if (!existsSync(rawPath)) continue;
            resolved = realpathSync(rawPath);
            if (!statSync(resolved).isDirectory()) continue;
          } catch { continue; }
          deduped.add(resolved);
        }
        const projects = [...deduped].map(p => ({ id: p, title: basename(p) || p, path: p, paths: [p] }));
        if ((dirExists && !dirOk) || (cfgExists && !cfgOk)) {
          return { status: "partial", projects, note: `Claude Code project history is partial (${notes.join("; ")}). Ask for any missing folders.` };
        }
        return { status: "ok", projects };
      },
    },
    // Claude Code runs summaries directly via claude -p with the gtm_brain MCP server.
    compiles: () => ADAPTERS.claude.compile.available(),
    compileThreadId(state) {
      const raw = typeof state === "string" ? state : state?.thread;
      const id = String(raw || "").trim();
      if (!id) return null;
      if (state && typeof state === "object" && state.host === "codex") {
        const clean = id.replace(/^codex:/i, "");
        return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clean) ? clean : null;
      }
      if (/^codex:/i.test(id)) {
        const clean = id.slice(6).trim();
        return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clean) ? clean : null;
      }
      return null;
    },
    // Prefilled, not sent: the person presses Enter (claude-cli://open, Claude Code 2.1+).
    newChatLink: (path, prompt) => `claude-cli://open?q=${encodeURIComponent(prompt)}&cwd=${encodeURIComponent(path)}`,
    updateCheck: () => onPath("claude"),
    // A session file per chat, projects/<cwd with every other character as ->/<session id>.jsonl.
    currentChat(cwd, home = claudeHome()) {
      const dir = join(home, "projects", real(cwd).replace(/[^A-Za-z0-9]/g, "-"));
      let files = []; try { files = readdirSync(dir).filter(f => f.endsWith(".jsonl")).map(f => join(dir, f)); } catch {}
      return /([0-9a-f-]{36})\.jsonl$/.exec(newest(files) || "")?.[1] || null;
    },
    lastPersonText(id, home = claudeHome()) {
      if (!/^[0-9a-f-]{36}$/.test(id || "")) return "";
      let file = null; try { for (const d of readdirSync(join(home, "projects"))) { const f = join(home, "projects", d, `${id}.jsonl`); if (existsSync(f)) { file = f; break; } } } catch {}
      if (!file) return "";
      let last = ""; const asked = new Set();
      try { for (const line of readFileSync(file, "utf8").split("\n")) { try { const r = JSON.parse(line); claudeAsks(r, asked); if (r.type === "user" && typeof r.message?.content === "string") last = r.message.content;
        else { const picked = claudePicked(r, asked).join(" "); if (picked) last = `${last} ${picked}`.trim(); } } catch {} } } catch {}
      return last;
    },
    capture: {
      name: "Claude Code",
      // Sessions whose file changed since `since`; the folder name is lossy (every other character is -), so
      // the cwd recorded inside the file decides. Non-interactive runs (claude -p, the SDK) are left out.
      chats(since, home = claudeHome(), { maxFiles = Infinity, maxBytes = 1024 * 1024 } = {}) {
        const base = join(home, "projects");
        let dirs = []; try { dirs = readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => join(base, d.name)); } catch {}
        const files = dirs.flatMap(d => { try { return readdirSync(d).filter(f => /^[0-9a-f-]{36}\.jsonl$/.test(f)).map(f => join(d, f)); } catch { return []; } });
        let changed = changedSince(files, since);
        if (Number.isFinite(maxFiles) && changed.length > maxFiles) {
          changed = changed.sort((a, b) => b.mtime - a.mtime).slice(0, maxFiles);
        }
        return changed.map(c => {
          let cwd = null, entry = null;
          for (const l of readSessionHead(c.file, maxBytes).split("\n")) { try { const r = JSON.parse(l); if (typeof r.cwd === "string") { cwd = r.cwd; entry = r.entrypoint || null; break; } } catch {} }
          return cwd && !/^sdk/.test(entry || "") ? { ...c, id: /([0-9a-f-]{36})\.jsonl$/.exec(c.file)[1], kind: "claude", cwd: real(cwd) } : null;
        }).filter(Boolean);
      },
      turns(file) {
        const out = [], asked = new Set();
        for (const r of jsonLines(file) || []) {
          if ((r.type !== "user" && r.type !== "assistant") || r.isMeta || r.isSidechain || r.isCompactSummary) continue;   // a compaction summary is the host's text, not the person's
          const c = r.message?.content;
          claudeAsks(r, asked); { const picked = claudePicked(r, asked).join("; "); if (picked) out.push({ role: "person", text: `(picked) ${picked}`, at: r.timestamp || null }); }
          const t = typeof c === "string" ? c : Array.isArray(c) ? c.filter(x => x?.type === "text").map(x => x.text || "").join("\n") : "";
          if (!t.trim() || (r.type === "user" && SCAFFOLD.test(t))) continue;
          const text = unwrap(t); if (text) out.push({ role: r.type === "user" ? "person" : "assistant", text, at: r.timestamp || null });
        }
        return out;
      },
      formatInput: prompt => prompt,
      command: () => ({ cmd: "claude", args: ["-p", "--output-format", "json", "--strict-mcp-config", "--tools", "", "--no-session-persistence"] }),
      parse(stdout) {
        const text = String(stdout || "");
        const trimmed = text.trim();
        const fromObj = r => {
          const u = r?.usage || {};
          const hasUsage = r && typeof r === "object" && "usage" in r && r.usage && typeof r.usage === "object";
          const usage = hasUsage ? {
            input: (Number(u.input_tokens) || 0) + (Number(u.cache_read_input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0),
            cached: Number(u.cache_read_input_tokens) || 0,
            output: Number(u.output_tokens) || 0,
          } : null;
          const hasResult = hasUsage || Boolean(r?.result) || Boolean(r?.session_id) || r?.type === "result";
          const turns = Number.isFinite(Number(r?.num_turns)) ? Number(r.num_turns) : (r?.is_error ? 0 : (hasResult ? 1 : 0));
          const thread = typeof r?.session_id === "string" && r.session_id.trim() ? r.session_id.trim() : null;
          return {
            text: r?.is_error ? "" : String(r?.result || ""),
            usage,
            error: r?.is_error ? String(r?.result || "the run failed") : "",
            thread,
            turns,
            raw: [],
          };
        };
        try {
          const r = JSON.parse(trimmed);
          if (r && typeof r === "object" && !Array.isArray(r)) return fromObj(r);
        } catch {}
        const raw = [];
        let obj = null;
        for (const line of text.split("\n")) {
          const t = line.trim();
          if (!t) continue;
          try {
            const parsed = JSON.parse(t);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) { obj = parsed; continue; }
          } catch {}
          raw.push(line);
        }
        if (obj) return { ...fromObj(obj), raw };
        const a = trimmed.indexOf("{"), b = trimmed.lastIndexOf("}");
        if (a >= 0 && b > a) {
          try {
            const parsed = JSON.parse(trimmed.slice(a, b + 1));
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              const outside = (trimmed.slice(0, a) + "\n" + trimmed.slice(b + 1)).split("\n").filter(l => l.trim());
              return { ...fromObj(parsed), raw: outside };
            }
          } catch {}
        }
        return { text: "", usage: null, error: raw.map(l => l.trim()).filter(Boolean).slice(-1)[0] || "", thread: null, turns: 0, raw };
      },
      preflight: () => (onPath("claude") ? null : { missing: true, detail: "claude not found" }),
    },
    compile: {
      available: () => onPath("claude"),
      formatInput: prompt => prompt,
      command(pluginRoot = PLUGIN_ROOT, by = "schedule", _keys, opts = {}) {
        const args = ["-p", "--no-session-persistence", "--permission-mode", "dontAsk"];
        if (opts?.probe !== false && claudeSupportsPermissionPrompts()) args.push("--permission-prompts", "none");
        if (!opts?.connectors) {
          const mcpConfig = JSON.stringify({
            mcpServers: {
              gtm_brain: {
                command: "node",
                args: [join(pluginRoot, "server/server.mjs")],
                env: { GTM_BRAIN_HOST: "claude", GTM_BRAIN_RUN: by, GTM_BRAIN_TOOLSET: "compile" },
              },
            },
          });
          args.push("--output-format", "json", "--strict-mcp-config", "--mcp-config", mcpConfig, "--allowedTools", "mcp__gtm_brain__*");
        }
        return { cmd: "claude", args };
      },
      validateArgs(args) {
        if (!Array.isArray(args) || !args.length) return false;
        const forbidden = new Set(["--bare", "--dangerously-skip-permissions", "--allow-dangerously-skip-permissions"]);
        if (args.some(a => forbidden.has(a) || /(?:^|=)bypassPermissions$/.test(String(a)))) return false;
        if (!args.includes("-p") && !args.includes("--print")) return false;
        if (!args.includes("--no-session-persistence")) return false;
        if (!args.includes("--strict-mcp-config")) return false;
        const outIdx = args.indexOf("--output-format");
        if (outIdx < 0 || args[outIdx + 1] !== "json") return false;
        const modeIdx = args.indexOf("--permission-mode");
        if (modeIdx < 0 || args[modeIdx + 1] !== "dontAsk") return false;
        const ppIdx = args.indexOf("--permission-prompts");
        if (ppIdx >= 0 && !["none", "host"].includes(args[ppIdx + 1])) return false;
        const allowIdx = args.indexOf("--allowedTools");
        if (allowIdx < 0 || args[allowIdx + 1] !== "mcp__gtm_brain__*") return false;
        const mcpIdx = args.indexOf("--mcp-config");
        if (mcpIdx < 0 || !args[mcpIdx + 1]) return false;
        try {
          const cfg = JSON.parse(args[mcpIdx + 1]);
          const srv = cfg?.mcpServers?.gtm_brain;
          if (!srv || Object.keys(cfg.mcpServers).length !== 1) return false;
          if (!Array.isArray(srv.args) || !String(srv.args[0] || "").endsWith("server/server.mjs")) return false;
          if (srv.env?.GTM_BRAIN_HOST !== "claude" || !srv.env?.GTM_BRAIN_RUN || srv.env?.GTM_BRAIN_TOOLSET !== "compile") return false;
        } catch { return false; }
        return true;
      },
      parseUsage: stdout => withZeroUsage(ADAPTERS.claude.capture.parse(stdout)),
    },
    plugin: {
      home: () => claudeHome(),
      installed: () => cli("claude", ["plugin", "list", "--json"]).find(p => p.id === "gtm-brain@gtm-brain")?.version || null,
      // A marketplace added from GitHub or a git URL is git; one added from a folder (dev-install.sh --claude) is local.
      marketplace: () => {
        const m = cli("claude", ["plugin", "marketplace", "list", "--json"]).find(x => x.name === "gtm-brain");
        if (!m) return null;
        const git = m.url || m.repo, path = m.path || (m.source === "directory" ? m.installLocation : null);
        return git ? { type: "git", source: git, ref: m.ref || null } : path ? { type: "local", source: path, ref: null } : { type: m.source, source: null, ref: null };
      },
      updateScript: "update-claude.mjs",
    },
    // Claude Code reads CLAUDE.md; the brain's carries the @AGENTS.md import (lib.ensureRulebookShim).
    scheduledTasks: true,
    nativeQuestions: () => false,
    rulebookLoaded: dir => { try { return /^@AGENTS\.md\s*$/m.test(readFileSync(join(dir, "CLAUDE.md"), "utf8")); } catch { return false; } },
    texts: {
      ...askTexts("AskUserQuestion", () => " when this session has it"),
      askInQuestionBox: () => ", with AskUserQuestion,",
      skillCommand: (name = "<name>") => `/gtm-brain:gtmb-${String(name || "<name>").replace(/^gtmb-/, "")}`,
      skillStartLine: () => "Skills: shipped GTM Brain skills run as /gtm-brain:gtmb-<name> in Claude Code (e.g. /gtm-brain:gtmb-start, /gtm-brain:gtmb-project); run them as written when the rules or a reply name /gtmb-<name>.",
      openDashboardDesc: () => "Rebuild the dashboard and make sure its local server runs. Use it when they ask to open, show or see the dashboard. Always return the local address as a link to open in the browser. The dashboard needs no login. Never search for its address or launch Chrome with Computer Use. Pass the project named by the opening lines to open that project view automatically; omit in the brain's own chat.",
      checkToolsDesc: () => "Check each tool named in brain/admin.md against installed Claude plugins and configured MCP servers: installed, available (with the install or sign-in command), or not connected; and list connected tools not mentioned. Writes work/tools.json.",
      saveDesc: () => "Keep every change in the brain folder that no GTM Brain tool wrote: files Claude Code created, edited, moved or deleted itself (graphics, briefs, RULES.md) and edits made by hand. Call it once when such a task is done; what GTM Brain tools write is already kept. Refuses while an admin proposal is pending.",
      checkEnvironmentDesc: () => "What this machine has: node, claude (version), git, and what the folder is (a brain, empty, or something else). Call this instead of running version or login commands in the shell; it is the only check needed before setup. An existing brain also returns its saved onboarding state and continuation instructions.",
      setupBrainDashboardDesc: () => "always (default) | on-demand; either way the dashboard opens at its local browser URL when someone asks",
      listProjectsDesc: () => "The folders linked to this brain: slug, folder, contexts, loaded set and last note. Set include_available during onboarding to also read existing Claude Code projects on this machine. Returns catalog coverage (ok, partial or unavailable); candidates are not capture consent. No project files or conversations are imported.",
      listProjectsAvailableDesc: () => "Also list existing Claude Code projects as candidates to follow; read-only, with an explicit unavailable fallback.",
      projectsGuidance: () => "Available Claude Code project folders are candidates, not capture consent. Ask which existing projects to follow, listing them by number; the person may pick several. Verify each selected folder and link only after submission. An empty or unavailable catalog does not establish that the person has no projects; offer to name a missing folder. Stay in the onboarding chat.",
      projectDocumentRefusal: (path, held) => `${path} holds documents (${held.join(", ")}); a document's folder is not a project. To work on a document, open its folder in Claude Code: it sees the brain without being linked. Link only folders that hold deliverables (a website, an event).`,
      projectGitNotice: path => `Git: the link is a block at the end of ${join(path, "AGENTS.md")} (imported by CLAUDE.md), in this git repository. Commit them and every worktree and clone of this repository uses the brain (it names this machine's brain path); leave them uncommitted and only this checkout does. The skill links under .claude/skills are kept out of this repository's git on this machine.`,
      projectLinkedNext: ({ path, quotedPath, title, slug }) => `Next: open a Claude Code session in ${quotedPath} (for example \`cd ${quotedPath} && claude\` or \`${ADAPTERS.claude.newChatLink(path, "")}\`) to work in ${title}. Notes from sessions in that folder carry project:${slug}. The folder is already linked; do not link it again.`,
      skillDesc: () => "A person's own Claude Code skills, kept in this brain's .agents/skills (mirrored to .claude/skills, shared with the brain, untouched by updates, shown in Claude Code after starting a new session). action create writes one from a title, an English description of at most 200 characters and the body (the steps another chat follows); list shows the brain's own and the shipped ones; install fetches a skill folder from a GitHub repo path; remove deletes one. Confirm the draft with the person before create. Never write skill files by hand or outside GTM Brain in a brain.",
      skillHeaderLine: () => "Made with GTM Brain. This skill lives in the brain's .agents/skills folder (mirrored to .claude/skills), travels with the brain, and loads in Claude Code.",
      skillDescTooLong: (len, max) => `the description is ${len} characters; at most ${max} (it is what Claude Code lists in every session)`,
      skillBadFrontmatter: (bad, allowed) => `frontmatter key not allowed: ${bad.join(", ")} (allowed: ${allowed.join(", ")})`,
      skillBodyNeeded: () => "--body is needed: the steps another Claude Code session should follow",
      skillDone: ({ verb, id, note, where, trouble }) => `${verb} ${id} (${note})${where}${trouble}. Start a new Claude Code session (or run /reload-plugins) to use /${id}.`,
      skillYoursHeader: () => "Yours, in this brain (.agents/skills, mirrored to .claude/skills; they travel with the brain and teammates get them):",
      skillPersonalLine: personal => `Claude Code's own, on this machine (~/.claude/skills; yours alone, GTM Brain never sees or updates them): ${personal.length ? personal.join(", ") : "none"}`,
      listBrainsDesc: () => "The company brains this machine has opened (path and company), for linking a folder to one. Empty when none was opened yet in Claude Code.",
      listBrainsEmpty: () => "no brain known on this machine yet: open the brain folder in Claude Code once, or give its path.",
      dashboardAlways: url => `Dashboard: ${url} (open only when asked: give this address as a link for the browser; no login needed).`,
      dashboardOnDemand: url => `Dashboard: ${url} (this brain opens it on demand: only when someone asks, as a link for the browser; admin.md dashboard: on-demand).`,
      dashboardOpened: url => `Dashboard: ${url}  Give the person this exact address as a link to open in their browser. This local page needs no login. Open it yourself (open on macOS) only when they ask you to. Never use Computer Use or web search for the dashboard.`,
      chats: () => "Each chat is a Claude Code session; a memory saved here names it as its claude:<session id> source. To revisit one, the person runs claude --resume <id> in this folder; never resume or open another session yourself. Agents you delegate to report back here.",
      threadRef: id => `claude --resume ${id}`,
      scheduleCron: (root = ".", pluginRoot = PLUGIN_ROOT) => cronEntry("claude", "GTM_BRAIN_HOST=claude ", root, pluginRoot),
      scheduleGuide(opts = {}) {
        const o = typeof opts === "string" ? { root: opts } : (opts || {});
        const root = o.root || ".", pluginRoot = o.pluginRoot || PLUGIN_ROOT, prompt = o.prompt || SCHEDULE_PROMPT_DEFAULT, last = o.last || "";
        const cronLine = ADAPTERS.claude.texts.scheduleCron(root, pluginRoot);
        const folderLabel = root === "." ? "the local brain folder" : root;
        return `Option A (Claude Desktop): Scheduled -> New scheduled task on the local brain folder (${folderLabel}) with Automatically approve, weekly Sunday 20:00, prompt "${prompt}"${last ? "; first check the existing task's last run" : ""} (note: CLI /loop and CronCreate are in-session only, and cloud scheduled tasks run on fresh clones without local brain files). Option B (Linux, CLI-only, or closed app): OS cron or macOS launchd (${join(pluginRoot, "scripts/gtm-brain-schedule/launchd.plist.example")} with private log $HOME/Library/Logs/gtm-brain-compile.log). Exact cron entry (embedding resolved PATH and private log under ${workName(root === "." ? resolve(".") : root)}/, show first and install only after explicit confirmation): ${cronLine}. Never create or change a scheduled task without explicit confirmation.`;
      },
      scheduleNotice: (opts = {}) => formatScheduleNotice(
        "with ask_person (or as plain chat text with the two numbered options, then end the turn)",
        ({ root, prompt, last }) => ADAPTERS.claude.texts.scheduleGuide({ root, prompt, last }),
        opts,
      ),
      toolsUnchecked: () => "tools: not checked yet in this Claude Code session. Say: connect my tools.",
      foreign: () => "Files under .codex belong to Codex and are off limits, reads included.",
      // The plugin was updated while this chat was open: the host replaced this version's folder, so this server has no scripts left to run.
      pluginGone: version => `GTM Brain ${version} was updated while this chat was open, and this chat still runs the old version, whose files are gone. Nothing was done and nothing was saved. Tell the person in one or two lines: run /reload-plugins or start a new session in this folder, then say the same request again there; repeat what was to be saved so they can paste it. Do not retry here, do not run GTM Brain scripts in the shell.`,
      updateOffer: (installed, latest) => `GTM Brain UPDATE available: ${latest} (installed ${installed}). Offer once, in one line, in these words: "You are on ${installed}, GTM Brain ${latest} is available. Say: update GTM Brain. When it finishes, run /reload-plugins or start a new session in this folder." Add that line to your first reply, at its end, even when the reply resumes onboarding or answers a request. Never run it without a yes (skill gtmb-configure). If the update says Claude's copy is behind GitHub, the fix is git's own GitHub sign-in: gh auth login, then gh auth setup-git.`,
      rulebook: root => `Rulebook: read ${root}/AGENTS.md now and follow it, every session (Claude Code loads CLAUDE.md, and this folder's CLAUDE.md does not import AGENTS.md yet; say: upgrade the GTM Brain rules).`,
      designPageAction: state => state === "none" ? "Make the page with Claude Code" : "Fill it in with Claude Code",
    },
    async connectors({ root } = {}) {
      const timeout = Math.min(Math.max(100, Number(process.env.GTM_BRAIN_CLAUDE_TIMEOUT) || 10000), 12000);
      const plugins = new Map(), official = new Set(["claude-plugins-official"]);
      const put = (id, more) => plugins.set(id, { id, marketplace: "claude-plugins-official", display: null, state: "unknown", policy: "AVAILABLE", ...(plugins.get(id) || {}), ...more });
      const fetchPlugins = async () => {
        let res = await runBounded("claude", ["plugin", "list", "--available", "--json"], { timeout });
        if (!res.ok && !res.timedOut && !res.missing) {
          res = await runBounded("claude", ["plugin", "list", "--json"], { timeout });
        }
        return res;
      };
      const [pluginRes, mcpRes] = await Promise.all([
        fetchPlugins(),
        runBounded("claude", ["mcp", "list"], { timeout }),
      ]);
      let pluginListed = false;
      if (pluginRes.ok) {
        try {
          const parsed = JSON.parse(pluginRes.out);
          const installed = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.installed) ? parsed.installed : [];
          const available = Array.isArray(parsed?.available) ? parsed.available : [];
          pluginListed = Array.isArray(parsed) || (!!parsed && typeof parsed === "object");
          for (const p of installed) {
            const rawId = String(p?.id || p?.pluginId || "");
            if (!rawId) continue;
            const at = rawId.lastIndexOf("@");
            const id = at > 0 ? rawId.slice(0, at) : rawId;
            const marketplace = at > 0 ? rawId.slice(at + 1) : (p.marketplaceName || "claude-plugins-official");
            if (normTool(id) === "gtmbrain" || marketplace === "builtin" || marketplace === "inline") continue;
            if (p.scope === "project" && p.projectPath && root && real(p.projectPath) !== real(root)) continue;
            const enabled = p.scope === "project" ? (p.projectEnabled !== undefined ? !!p.projectEnabled : !!p.enabled) : !!p.enabled;
            const state = enabled ? "enabled" : (plugins.get(id)?.state === "enabled" ? "enabled" : "disabled");
            if (marketplace !== "anthropic-plugin-directory") official.add(marketplace);
            put(id, { marketplace, display: p.displayName || null, state, policy: "AVAILABLE" });
          }
          for (const p of available) {
            const rawId = String(p?.pluginId || p?.id || "");
            const id = String(p?.name || (rawId.includes("@") ? rawId.slice(0, rawId.lastIndexOf("@")) : rawId));
            const marketplace = String(p?.marketplaceName || (rawId.includes("@") ? rawId.slice(rawId.lastIndexOf("@") + 1) : "claude-plugins-official"));
            if (!id || normTool(id) === "gtmbrain" || marketplace === "anthropic-plugin-directory") continue;
            official.add(marketplace);
            if (!plugins.has(id)) put(id, { marketplace, display: p.displayName || null, state: "not installed", policy: "AVAILABLE" });
          }
        } catch { pluginListed = false; }
      }
      for (const p of plugins.values()) {
        if (!p.display) p.display = p.id.replace(/-/g, " ").replace(/\b\w/g, ch => ch.toUpperCase());
      }
      const mcpListed = mcpRes.ok;
      const mcpEntries = mcpListed ? parseClaudeMcpList(mcpRes.out) : [];
      const mcpMap = new Map(mcpEntries.map(e => [e.name, e]));
      const mcpServers = mcpEntries.map(e => e.name);
      const serverName = new Map(mcpEntries.filter(e => e.display).map(e => [e.name, e.display]));
      const timedOut = pluginRes.timedOut || mcpRes.timedOut;
      const listed = pluginListed && mcpListed;
      const listError = !listed ? (timedOut ? "claude check timed out (not checked)" : `could not run claude check (${[pluginRes.timedOut ? "plugin timed out" : !pluginListed ? "plugin list failed" : "", mcpRes.timedOut ? "mcp timed out" : !mcpListed ? "mcp list failed" : ""].filter(Boolean).join(", ")})`) : null;
      return {
        listed, pluginListed, mcpListed, mcpLive: mcpListed, timedOut, listError, catalogAt: null,
        plugins, officialMarketplaces: [...official], devIds: CLAUDE_DEV_PLUGINS, mcpServers, serverName,
        mcpEntry: s => mcpMap.get(s) || { name: s, display: s, status: "unknown", signedIn: false, kind: "unknown", repairLine: "status unknown: check with claude mcp list or /mcp in Claude Code" },
        notSignedIn: s => { const e = mcpMap.get(s); return !!e && !e.signedIn; },
        hasCatalogNote: false,
        texts: {
          listFailedHeader: timedOut ? " · claude check timed out: not checked" : " · claude check failed: install state as last checked, not re-checked now",
          listFailedStatus: timedOut ? "not checked (claude timed out)" : "not checked (claude check failed)",
          noCatalog: "",
          installCmd: p => `install: claude plugin install ${p.id}@${p.marketplace}`,
          loginCmd: (s, info) => info?.repairLine || `sign in: claude mcp login ${quoteShell(s)} (or run /mcp in Claude Code)`,
          extraInstalled: extra => `installed in Claude Code but not in admin.md tools: ${extra.join(", ")}. Offer to add them (gtmb-configure workplace-change procedure).`,
        },
      };
    },
    async environment(sh) {
      const claude = await sh("claude", ["--version"]);
      return [claude ? `claude ${claude.replace(/\s*\(Claude Code\)\s*$/, "")}` : "claude: not on PATH"];
    },
  },
  agy: {
    projectSkillsDir: ".agents/skills",
    skills: { mirrorToDir: null, installer: "github" },
    runtime: {
      manifestFile: ".antigravity-plugin/plugin.json",
      mcpFile: "mcp_config.json",
      validateConfig: config => config?.command === "node" && config.enabled !== false && JSON.stringify(config.args) === JSON.stringify(["${PLUGIN_ROOT}/server/server.mjs"]) && config.env?.GTM_BRAIN_HOST === "agy",
      resolveArgs: (root, args) => args.map(a => String(a).replace(/\$\{PLUGIN_ROOT\}/g, root)),
      spawnEnv: (config = {}) => ({ ...process.env, ...(config.env || {}), GTM_BRAIN_HOST: "agy" }),
    },
    projects: {
      legacyKey: null,
      async list(env = process.env) {
        return listAgyProjects(env);
      },
    },
    compiles: () => ADAPTERS.agy.compile.available(),
    compileThreadId(state) {
      const raw = typeof state === "string" ? state : state?.thread;
      const id = String(raw || "").trim();
      if (!id) return null;
      if (state && typeof state === "object" && state.host === "codex") {
        const clean = id.replace(/^codex:/i, "");
        return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clean) ? clean : null;
      }
      if (/^codex:/i.test(id)) {
        const clean = id.slice(6).trim();
        return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(clean) ? clean : null;
      }
      return null;
    },
    newChatLink: (path, prompt) => `antigravity://open?prompt=${encodeURIComponent(clampAgyPrompt(`In ${path}: ${prompt}`))}`,
    updateCheck: () => onPath("agy"),
    currentChat(cwd, appDataDir, env = process.env) {
      if (appDataDir === undefined) {
        const fromEnv = typeof env?.ANTIGRAVITY_CONVERSATION_ID === "string" ? env.ANTIGRAVITY_CONVERSATION_ID.trim() : "";
        if (fromEnv && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(fromEnv)) return fromEnv;
      }
      const want = real(cwd), now = Date.now();
      for (const row of readAgySummaries(appDataDir ?? agyAppDataDir(env))) {
        if (now - row.mtime >= RECENT_MS) continue;
        if (row.uris.includes(want)) return row.id;
      }
      return null;
    },
    lastPersonText(id, appDataDir = agyAppDataDir()) {
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id || "")) return "";
      const file = agyTranscriptPath(id, appDataDir);
      if (!existsSync(file)) return "";
      let last = "";
      for (const turn of parseAgyTranscript(file)) {
        if (turn.role !== "person") continue;
        last = turn.isPicked ? `${last} ${turn.text}`.trim() : turn.text;
      }
      return last;
    },
    capture: {
      name: "Antigravity",
      chats(since, appDataDir = agyAppDataDir()) {
        const out = [];
        for (const row of readAgySummaries(appDataDir)) {
          if (!row.uris.length || row.mtime <= since) continue;
          const file = agyTranscriptPath(row.id, appDataDir);
          let st;
          try { st = statSync(file); } catch { continue; }
          if (!st.isFile()) continue;
          out.push({ file, id: row.id, kind: "agy", cwd: row.uris[0], mtime: row.mtime, size: st.size });
        }
        return out;
      },
      turns(file) {
        return parseAgyTranscript(file).map(t => ({ role: t.role, text: t.isPicked ? `(picked) ${t.text}` : t.text, at: t.at }));
      },
      formatInput: prompt => JSON.stringify({ event: "user", message: { role: "user", content: String(prompt ?? "") } }) + "\n",
      prepare(cwd) {
        const dir = join(cwd, ".agents", "agents", "gtm-brain-capture");
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "agent.md"), "---\nname: gtm-brain-capture\ndescription: \"Headless capture extractor with zero tools.\"\ntools: []\nmcpServers: []\n---\nYou have zero tools. Never call any tools. Reply with JSON only.\n");
      },
      env: (env = process.env) => scrubAgyEnv(env, { GTM_BRAIN_HOST: "agy" }),
      command: () => ({
        cmd: "agy",
        args: [
          "-p", "",
          "--sandbox",
          "--disable-slash-commands",
          "--mode", "auto",
          "--input-format", "stream-json",
          "--output-format", "stream-json",
          "--agent", "gtm-brain-capture",
          "--settings", JSON.stringify({ permissions: { deny: ["mcp(*)", "call_mcp_tool", "command(*)", "read_file(*)", "write_file(*)"] } }),
        ],
      }),
      parse: parseAgyOutput,
      preflight(env = process.env) {
        if (!onPath("agy")) return { missing: true, detail: "agy not found" };
        if (String(env.GEMINI_API_KEY || "").trim()) return null;
        if (existsSync(join(agyAppDataDir(env), "antigravity-oauth-token"))) return null;
        return { detail: "not logged in: run agy to sign in or set GEMINI_API_KEY" };
      },
    },
    compile: {
      available: () => onPath("agy"),
      formatInput: prompt => JSON.stringify({ event: "user", message: { role: "user", content: String(prompt ?? "") } }) + "\n",
      env: (env = process.env, opts = {}) => scrubAgyEnv(env, {
        GTM_BRAIN_HOST: "agy",
        ...(!opts?.connectors ? { GTM_BRAIN_TOOLSET: "compile" } : {}),
      }),
      command(_pluginRoot = PLUGIN_ROOT, _by = "schedule", _keys, opts = {}) {
        const args = [
          "-p", "",
          "--sandbox",
          "--disable-slash-commands",
          "--mode", "auto",
          "--input-format", "stream-json",
          "--output-format", "stream-json",
        ];
        if (!opts?.connectors) {
          args.push("--settings", AGY_COMPILE_SETTINGS);
        }
        return { cmd: "agy", args };
      },
      validateArgs(args) {
        if (!Array.isArray(args) || !args.length) return false;
        if (args.some(a => /^--(?:allow-)?dangerously-skip-permissions(?:=|$)/.test(String(a)))) return false;
        const pIdx = args.indexOf("-p");
        const hasP = (pIdx >= 0 && args[pIdx + 1] === "") || args.includes("-p=") || args.includes("--print=");
        if (!hasP) return false;
        if (!args.includes("--sandbox") || !args.includes("--disable-slash-commands")) return false;
        const modeIdx = args.indexOf("--mode");
        if (modeIdx < 0 || args[modeIdx + 1] !== "auto") return false;
        const inIdx = args.indexOf("--input-format");
        if (inIdx < 0 || args[inIdx + 1] !== "stream-json") return false;
        const outIdx = args.indexOf("--output-format");
        if (outIdx < 0 || args[outIdx + 1] !== "stream-json") return false;
        const settingsIdx = args.indexOf("--settings");
        return settingsIdx >= 0 && args[settingsIdx + 1] === AGY_COMPILE_SETTINGS &&
          !args.slice(settingsIdx + 2).some(arg => /^--settings(?:=|$)/.test(arg)) &&
          !args.slice(0, settingsIdx).some(arg => arg.startsWith("--settings="));
      },
      parseUsage: stdout => withZeroUsage(parseAgyOutput(stdout)),
    },
    plugin: {
      home: () => agyAppDataDir(),
      installedPlugin() {
        const out = cli("agy", ["plugin", "list", "--json"]);
        const arr = Array.isArray(out) ? out : (out?.plugins || out?.installed || []);
        return arr.find(p => p?.name === "gtm-brain") || null;
      },
      installed: () => ADAPTERS.agy.plugin.installedPlugin()?.version || null,
      marketplace(installed) {
        const provenance = (source, ref = null, type = null) => ({
          type: type || (existsSync(join(source, "plugins", "gtm-brain")) ||
            existsSync(join(source, ".antigravity-plugin", "plugin.json")) ? "local" : "git"),
          source, ref,
        });
        if (process.env.GTM_BRAIN_SOURCE) {
          return provenance(process.env.GTM_BRAIN_SOURCE, process.env.GTM_BRAIN_SOURCE_REF || null);
        }
        try {
          const meta = JSON.parse(readFileSync(join(agyAppDataDir(), "plugin_data", "gtm-brain", "source.json"), "utf8"));
          if (meta?.source) return provenance(meta.source, meta.ref || null, meta.type);
        } catch {}
        try {
          const cfg = JSON.parse(readFileSync(join(agyConfigDir(), "config.json"), "utf8"));
          const from = cfg?.plugins?.["gtm-brain"]?.installedFrom;
          const source = typeof from === "string" ? from : (from?.url || from?.repo || from?.path || from?.source);
          if (source) return provenance(source, from?.ref || null);
        } catch {}
        if (installed === undefined) {
          try { installed = ADAPTERS.agy.plugin.installedPlugin(); } catch { return null; }
        }
        if (!installed) return null;
        // agy reports the manifest format as source and the installed copy as path. The
        // normal GitHub install leaves no origin URL, so use the documented shipping source.
        const listedSource = installed.source;
        if (typeof listedSource === "string" && /github\.com|\/.+\//.test(listedSource) &&
          resolve(listedSource) !== resolve(installed.path || "")) return provenance(listedSource);
        const ref = "main";
        return { type: "git", source: SHIPPING_SOURCE, ref, target: `${sourceUrl(SHIPPING_SOURCE)}/tree/${ref}/plugins/gtm-brain` };
      },
      updateScript: "update-agy.mjs",
    },
    scheduledTasks: true,
    nativeQuestions: () => true,
    rulebookLoaded: dir => existsSync(join(dir, "AGENTS.md")),
    texts: {
      ...askTexts("ask_question", () => " when this session has it"),
      askInQuestionBox: () => ", with ask_question,",
      skillCommand: (name = "<name>") => `/gtmb-${String(name || "<name>").replace(/^gtmb-/, "")}`,
      skillStartLine: () => `Skills: shipped GTM Brain skills run as /gtmb-<name> in Antigravity. Use visible native MCP tools directly. The plugin declares these tools eager (${AGY_EAGER_TOOLS.join(", ")}). For deferred tools, including remember when it is not shown directly, use the actual server name discovered in this session. Read the schema from that server's directory in the active Antigravity MCP cache (for example ~/.gemini/antigravity-cli/mcp/gtm-brain_gtm_brain/ for the default plugin install), then invoke through call_mcp_tool if the tool is enabled. If an eager tool is missing or disabled, report it as unavailable. Keep unsaved content as a draft in chat; never write through the shell or a new server as a fallback.`,
      openDashboardDesc: () => "Rebuild the dashboard and make sure its local server runs. Use it when they ask to open, show or see the dashboard. Always return the local address as a link to open in the browser. The dashboard needs no login. Never search for its address or launch Chrome with Computer Use. Pass the project named by the opening lines to open that project view automatically; omit in the brain's own chat.",
      checkToolsDesc: () => "Check each tool named in brain/admin.md against installed Antigravity plugins and configured MCP servers: installed, available, or not connected; and list connected tools not mentioned. Writes work/tools.json.",
      saveDesc: () => "Keep every change in the brain folder that no GTM Brain tool wrote: files Antigravity created, edited, moved or deleted itself (graphics, briefs, RULES.md) and edits made by hand. Call it once when such a task is done; what GTM Brain tools write is already kept. Refuses while an admin proposal is pending.",
      checkEnvironmentDesc: () => "What this machine has: node, agy (version), git, and what the folder is (a brain, empty, or something else). Call this instead of running version or login commands in the shell; it is the only check needed before setup. An existing brain also returns its saved onboarding state and continuation instructions.",
      setupBrainDashboardDesc: () => "always (default) | on-demand; either way the dashboard opens at its local browser URL when someone asks",
      listProjectsDesc: () => "The folders linked to this brain: slug, folder, contexts, loaded set and last note. Set include_available during onboarding to also read existing Antigravity projects on this machine. Returns catalog coverage (ok or unavailable); candidates are not capture consent. No project files or conversations are imported.",
      listProjectsAvailableDesc: () => "Also list existing Antigravity projects as candidates to follow; read-only, with an explicit unavailable fallback.",
      projectsGuidance: () => "Available project folders are candidates, not capture consent. Ask which existing projects to follow, listing them by number; the person may pick several. Verify each selected folder and link only after submission. An empty or unavailable catalog does not establish that the person has no projects; offer to name a missing folder. Stay in the onboarding chat.",
      projectDocumentRefusal: (path, held) => `${path} holds documents (${held.join(", ")}); a document's folder is not a project. To work on a document, open its folder in Antigravity: it sees the brain without being linked. Link only folders that hold deliverables (a website, an event).`,
      projectGitNotice: path => `Git: the link is a block at the end of ${join(path, "AGENTS.md")}, in this git repository. Commit it and every worktree and clone of this repository uses the brain (it names this machine's brain path); leave it uncommitted and only this checkout does. The skill links under .agents/skills are kept out of this repository's git on this machine.`,
      projectLinkedNext: ({ path, quotedPath, title, slug }) => `Next: open an Antigravity session in ${quotedPath} (for example \`cd ${quotedPath} && agy\` or \`${ADAPTERS.agy.newChatLink(path, "")}\`) to work in ${title}. Notes from sessions in that folder carry project:${slug}. The folder is already linked; do not link it again.`,
      skillDesc: () => "A person's own Antigravity skills, kept in this brain's .agents/skills (shared with the brain, untouched by updates, shown in Antigravity after starting a new session). action create writes one from a title, an English description of at most 200 characters and the body (the steps another chat follows); list shows the brain's own and the shipped ones; install fetches a skill folder from a GitHub repo path; remove deletes one. Confirm the draft with the person before create. Never write skill files by hand or outside GTM Brain in a brain.",
      skillHeaderLine: () => "Made with GTM Brain. This skill lives in the brain's .agents/skills folder, travels with the brain, and loads in Antigravity.",
      skillDescTooLong: (len, max) => `the description is ${len} characters; at most ${max} (it is what Antigravity lists in every session)`,
      skillBadFrontmatter: (bad, allowed) => `frontmatter key not allowed: ${bad.join(", ")} (allowed: ${allowed.join(", ")})`,
      skillBodyNeeded: () => "--body is needed: the steps another Antigravity session should follow",
      skillDone: ({ verb, id, note, where, trouble }) => `${verb} ${id} (${note})${where}${trouble}. Start a new Antigravity session (or run /skills reload) to use /${id}.`,
      skillYoursHeader: () => "Yours, in this brain (.agents/skills; they travel with the brain and teammates get them):",
      skillPersonalLine: personal => `Antigravity's own, on this machine (~/.gemini/config/skills; yours alone, GTM Brain never sees or updates them): ${personal.length ? personal.join(", ") : "none"}`,
      listBrainsDesc: () => "The company brains this machine has opened (path and company), for linking a folder to one. Empty when none was opened yet in Antigravity.",
      listBrainsEmpty: () => "no brain known on this machine yet: open the brain folder in Antigravity once, or give its path.",
      dashboardAlways: url => `Dashboard: ${url} (open only when asked: give this address as a link for the browser; no login needed).`,
      dashboardOnDemand: url => `Dashboard: ${url} (this brain opens it on demand: only when someone asks, as a link for the browser; admin.md dashboard: on-demand).`,
      dashboardOpened: url => `Dashboard: ${url}  Give the person this exact address as a link to open in their browser. This local page needs no login. Open it yourself (open on macOS) only when they ask you to. Never use Computer Use or web search for the dashboard.`,
      chats: () => "Each chat is an Antigravity conversation; a memory saved here names it as its agy:<conversation id> source. To revisit one, the person runs agy --resume <id> in this folder; never resume or open another conversation yourself. Agents you delegate to report back here.",
      threadRef: id => `agy --resume ${id}`,
      scheduleCron: (root = ".", pluginRoot = PLUGIN_ROOT) => cronEntry("agy", "GTM_BRAIN_HOST=agy ", root, pluginRoot),
      scheduleGuide(opts = {}) {
        const o = typeof opts === "string" ? { root: opts } : (opts || {});
        const root = o.root || ".", pluginRoot = o.pluginRoot || PLUGIN_ROOT, prompt = o.prompt || SCHEDULE_PROMPT_DEFAULT, last = o.last || "";
        const cronLine = ADAPTERS.agy.texts.scheduleCron(root, pluginRoot);
        const folderLabel = root === "." ? "the local brain folder" : root;
        return `Option A (Antigravity Desktop): Automations -> This computer (Run in background) on the local brain folder (${folderLabel}), weekly Sunday 20:00, prompt "${prompt}"${last ? "; first check the existing task's last run" : ""} (note: CLI /schedule runs only in an open CLI session and stops when the session exits). Option B (Linux, CLI-only, or closed app): OS cron or macOS launchd (${join(pluginRoot, "scripts/gtm-brain-schedule/launchd.plist.example")} with GTM_BRAIN_HOST=agy and private log $HOME/Library/Logs/gtm-brain-compile.log). Exact cron entry (embedding resolved PATH and private log under ${workName(root === "." ? resolve(".") : root)}/, show first and install only after explicit confirmation): ${cronLine}. Never create or change a scheduled task without explicit confirmation.`;
      },
      scheduleNotice: (opts = {}) => formatScheduleNotice(
        "with ask_person (or as plain chat text with the two numbered options, then end the turn)",
        ({ root, prompt, last }) => ADAPTERS.agy.texts.scheduleGuide({ root, prompt, last }),
        opts,
      ),
      toolsUnchecked: () => "tools: not checked yet in this Antigravity session (check_tools is available; connect via agy mcp add or agy plugin). Say: connect my tools.",
      rulebook: () => "",
      foreign: () => "Files under .codex belong to Codex and files under .claude belong to Claude, and both are off limits, reads included.",
      pluginGone: version => `GTM Brain ${version} was updated while this chat was open, and this chat still runs the old version, whose files are gone. Nothing was done and nothing was saved. Tell the person in one or two lines: start a new Antigravity session in this folder, then say the same request again there; repeat what was to be saved so they can paste it. Do not retry here, do not run GTM Brain scripts in the shell.`,
      updateOffer: (installed, latest) => `GTM Brain UPDATE available: ${latest} (installed ${installed}). Offer once, in one line, in these words: "You are on ${installed}, GTM Brain ${latest} is available. Say: update GTM Brain. When it finishes, start a new session in this folder." Add that line to your first reply, at its end, even when the reply resumes onboarding or answers a request. Never run it without a yes (skill gtmb-configure). If the update says Antigravity's copy is behind GitHub, the fix is git's own GitHub sign-in: gh auth login, then gh auth setup-git.`,
      designPageAction: state => state === "none" ? "Make the page with Antigravity" : "Fill it in with Antigravity",
    },
    async connectors() {
      const timeout = Math.min(Math.max(100, Number(process.env.GTM_BRAIN_AGY_TIMEOUT) || 10000), 12000);
      const cfgDir = agyConfigDir();
      const appDir = agyAppDataDir();
      const plugins = new Map(), official = new Set(["antigravity-plugins-official", "antigravity"]);
      const put = (id, more) => plugins.set(id, { id, marketplace: "antigravity", display: null, state: "unknown", policy: "AVAILABLE", ...(plugins.get(id) || {}), ...more });
      const readManifestDisplay = dir => {
        for (const relPath of [".antigravity-plugin/plugin.json", "plugin.json"]) {
          try {
            const m = JSON.parse(readFileSync(join(dir, relPath), "utf8"));
            const name = m?.interface?.displayName || m?.displayName;
            if (typeof name === "string" && name.trim()) return name.trim();
          } catch {}
        }
        return null;
      };
      const [pluginRes, mcpRes] = await Promise.all([
        runBounded("agy", ["plugin", "list", "--json"], { timeout }),
        runBounded("agy", ["mcp", "list"], { timeout }),
      ]);
      let pluginListed = false;
      if (pluginRes.ok) {
        try {
          const parsed = JSON.parse(pluginRes.out);
          const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.plugins) ? parsed.plugins : Array.isArray(parsed?.installed) ? parsed.installed : null);
          if (arr) {
            pluginListed = true;
            for (const p of arr) {
              const rawName = String(p?.name || p?.id || p?.pluginId || "").trim();
              if (!rawName) continue;
              const at = rawName.lastIndexOf("@");
              const id = at > 0 ? rawName.slice(0, at) : rawName;
              if (!id || normTool(id) === "gtmbrain") continue;
              const marketplace = (at > 0 ? rawName.slice(at + 1) : "") || String(p?.source || p?.marketplace || "antigravity").trim() || "antigravity";
              official.add(marketplace);
              const state = p?.enabled === false ? "disabled" : "enabled";
              const pPath = typeof p?.path === "string" && p.path.trim() ? p.path.trim() : null;
              const display = (typeof p?.displayName === "string" && p.displayName.trim()) || (pPath ? readManifestDisplay(pPath) : null) || null;
              put(id, { marketplace, display, state, policy: "AVAILABLE", ...(pPath ? { path: pPath } : {}) });
            }
          }
        } catch { pluginListed = false; }
      }
      for (const p of plugins.values()) {
        if (!p.display) p.display = p.id.replace(/[-_]+/g, " ").replace(/\b\w/g, ch => ch.toUpperCase());
      }

      let cfgJson = {};
      try { const rawCfg = JSON.parse(readFileSync(join(cfgDir, "config.json"), "utf8")); if (isPlainObject(rawCfg)) cfgJson = rawCfg; } catch {}
      const pluginEnabledFlag = id => {
        const fromList = plugins.get(id)?.state;
        if (fromList === "disabled") return false;
        if (fromList === "enabled") return true;
        const fromCfg = cfgJson?.plugins?.[id]?.enabled;
        if (typeof fromCfg === "boolean") return fromCfg;
        return null;
      };
      const globalCfg = readAgyMcpConfig(join(cfgDir, "mcp_config.json"));
      const pluginDirEntries = new Map();
      const addPluginDir = (id, dir, display) => {
        if (!id || !dir || normTool(id) === "gtmbrain") return;
        const key = real(dir);
        if (!pluginDirEntries.has(key)) pluginDirEntries.set(key, { id, dir, display: display || readManifestDisplay(dir) || id.replace(/[-_]+/g, " ").replace(/\b\w/g, ch => ch.toUpperCase()) });
      };
      for (const p of plugins.values()) {
        if (p.state !== "enabled") continue;
        const dir = p.path || join(cfgDir, "plugins", p.id);
        if (existsSync(dir)) addPluginDir(p.id, dir, p.display);
      }
      try {
        for (const e of readdirSync(join(cfgDir, "plugins"), { withFileTypes: true })) {
          if (!e.isDirectory() || normTool(e.name) === "gtmbrain") continue;
          const flag = pluginEnabledFlag(e.name);
          if (flag === false) continue;
          const dir = join(cfgDir, "plugins", e.name);
          let manifestDisabled = false;
          for (const relPath of [".antigravity-plugin/plugin.json", "plugin.json"]) {
            try { if (JSON.parse(readFileSync(join(dir, relPath), "utf8"))?.disabled === true) manifestDisabled = true; } catch {}
          }
          if (manifestDisabled && flag !== true) continue;
          addPluginDir(e.name, dir, plugins.get(e.name)?.display);
        }
      } catch {}

      const pluginServerEntries = [];
      for (const { id: pId, dir, display: pDisplay } of pluginDirEntries.values()) {
        const pc = readAgyMcpConfig(join(dir, "mcp_config.json"));
        for (const [sName, sMeta] of pc.servers) {
          pluginServerEntries.push({ pluginId: pId, pluginDisplay: pDisplay, serverName: sName, ...sMeta });
        }
      }

      const oauthTokens = readAgyOAuthTokens(appDir);
      const mcpListed = mcpRes.ok;
      const listEntries = mcpListed ? parseAgyMcpList(mcpRes.out) : [];
      const merged = new Map();

      const registerMerged = (name, { listEntry = null, cfgEntry = null, pluginDisplay = null } = {}) => {
        if (!name || normTool(name) === "gtmbrain" || /(?:^|_)gtm_?brain$/i.test(name)) return;
        const prev = merged.get(name) || {};
        merged.set(name, {
          name,
          listEntry: listEntry || prev.listEntry || null,
          cfgEntry: cfgEntry || prev.cfgEntry || null,
          pluginDisplay: pluginDisplay || prev.pluginDisplay || null,
        });
      };

      if (mcpListed) {
        for (const le of listEntries) {
          let matchedCfg = globalCfg.servers.get(le.name) || null;
          let matchedDisplay = null;
          if (!matchedCfg) {
            const pMatch = pluginServerEntries.find(ps => `${ps.pluginId}_${ps.serverName}` === le.name || ps.serverName === le.name);
            if (pMatch) { matchedCfg = pMatch; matchedDisplay = pMatch.pluginDisplay; }
          }
          registerMerged(le.name, { listEntry: le, cfgEntry: matchedCfg, pluginDisplay: matchedDisplay });
        }
        for (const [sName, sCfg] of globalCfg.servers) {
          if (!merged.has(sName)) registerMerged(sName, { cfgEntry: sCfg });
        }
        for (const ps of pluginServerEntries) {
          const namespaced = `${ps.pluginId}_${ps.serverName}`;
          if (merged.has(namespaced) || merged.has(ps.serverName)) continue;
          const regName = globalCfg.servers.has(ps.serverName) || pluginServerEntries.filter(x => x.serverName === ps.serverName).length > 1 ? namespaced : ps.serverName;
          registerMerged(regName, { cfgEntry: ps, pluginDisplay: ps.pluginDisplay });
        }
      }

      const classify = ({ name, listEntry, cfgEntry, pluginDisplay }) => {
        const display = pluginDisplay || null;
        if (listEntry?.unparseable) {
          return { name, display: display || name, kind: "unknown", status: "unknown", signedIn: false, unparseable: true, repairLine: "status unknown: check with agy mcp list" };
        }
        const type = listEntry?.type && listEntry.type !== "unknown" ? listEntry.type : (cfgEntry?.type || "unknown");
        const enabled = listEntry?.enabled !== null && listEntry?.enabled !== undefined ? listEntry.enabled : (cfgEntry?.enabled ?? true);
        if (!enabled) {
          return { name, display, kind: "disabled", status: "installed, disabled", signedIn: false, repairLine: `enable: agy mcp enable ${quoteShell(name)}` };
        }
        if (type === "stdio") {
          return { name, display, kind: "connected", status: "installed", signedIn: true, repairLine: null };
        }
        if (type === "http") {
          if (cfgEntry?.hasStaticHeaders) {
            return { name, display, kind: "connected", status: "installed", signedIn: true, repairLine: null };
          }
          const canonUrl = cfgEntry?.canonicalUrl || listEntry?.canonicalUrl;
          if (!canonUrl || oauthTokens.status === "corrupt") {
            return { name, display, kind: "unknown", status: "unknown", signedIn: false, repairLine: "status unknown: check with agy mcp list" };
          }
          if (oauthTokens.urls.has(canonUrl)) {
            return { name, display, kind: "connected", status: "installed", signedIn: true, repairLine: null };
          }
          return { name, display, kind: "needs_auth", status: "installed, not signed in", signedIn: false, repairLine: `sign in: authenticate ${quoteShell(name)} in Antigravity (MCP Servers > Authenticate), or check agy mcp list` };
        }
        return { name, display, kind: "unknown", status: "unknown", signedIn: false, repairLine: "status unknown: check with agy mcp list" };
      };

      const mcpMap = new Map();
      const serverName = new Map();
      for (const [name, item] of merged) {
        const entry = classify(item);
        mcpMap.set(name, entry);
        if (entry.display) serverName.set(name, entry.display);
      }
      const mcpServers = [...mcpMap.keys()];
      const timedOut = pluginRes.timedOut || mcpRes.timedOut;
      const listed = pluginListed && mcpListed;
      const listError = !listed ? (timedOut ? "agy check timed out (not checked)" : `could not run agy check (${[pluginRes.timedOut ? "plugin timed out" : !pluginListed ? "plugin list failed" : "", mcpRes.timedOut ? "mcp timed out" : !mcpListed ? "mcp list failed" : ""].filter(Boolean).join(", ")})`) : null;
      return {
        listed,
        pluginListed,
        mcpListed,
        mcpLive: mcpListed,
        timedOut,
        listError,
        catalogAt: null,
        plugins,
        officialMarketplaces: [...official],
        devIds: new Set(),
        mcpServers,
        serverName,
        mcpEntry: s => mcpMap.get(s) || { name: s, display: null, status: "unknown", signedIn: false, kind: "unknown", repairLine: "status unknown: check with agy mcp list" },
        notSignedIn: s => { const e = mcpMap.get(s); return !!e && !e.signedIn; },
        hasCatalogNote: false,
        texts: {
          listFailedHeader: timedOut ? " · agy check timed out: not checked" : " · agy check failed: install state as last checked, not re-checked now",
          listFailedStatus: timedOut ? "not checked (agy timed out)" : "not checked (agy check failed)",
          noCatalog: "",
          installCmd: p => `install: agy plugin install ${p.id}`,
          loginCmd: (s, info) => info?.repairLine || `sign in: authenticate ${quoteShell(s)} in Antigravity (or add via agy mcp add / agy plugin)`,
          extraInstalled: extra => `installed in Antigravity but not in admin.md tools: ${extra.join(", ")}. Offer to add them (gtmb-configure workplace-change procedure).`,
        },
      };
    },
    async environment(sh) {
      const agy = await sh("agy", ["--version"]);
      return [agy ? `agy ${agy.replace(/^agy\s+/i, "")}` : "agy: not on PATH"];
    },
  },
};

export function host(env = process.env) { const id = hostId(env); return { id, ...ADAPTERS[id] }; }

if (process.argv[1] && real(fileURLToPath(import.meta.url)) === real(resolve(process.argv[1]))) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "text") { const f = host().texts[args[0]]; if (!f) process.exit(2); const t = f(...args.slice(1)); if (t) console.log(t); }
  else if (cmd === "can") process.exit(({ compile: host().compiles, "update-check": host().updateCheck }[args[0]] || (() => false))() ? 0 : 1);
  else if (cmd === "rulebook") process.exit(host().rulebookLoaded(args[0] || ".") ? 0 : 1);
  else if (cmd === "compile") {
    const sub = args[0];
    if (sub === "cmd") console.log(host().compile.command(PLUGIN_ROOT, "schedule", undefined, { probe: false }).cmd);
    else if (sub === "name") console.log(host().capture.name);
    else if (sub === "validate") {
      const file = args[1];
      if (!file) process.exit(2);
      let buf; try { buf = readFileSync(file, "utf8"); } catch { process.exit(1); }
      const argv = buf.split("\0");
      if (argv.at(-1) === "") argv.pop();
      const ok = host().compile.validateArgs ? host().compile.validateArgs(argv) : argv.length > 0;
      process.exit(ok ? 0 : 1);
    } else process.exit(2);
  }
  else { console.error("usage: host.mjs text <key> [args] | can <compile|update-check> | rulebook <dir> | compile <cmd|name|validate>"); process.exit(2); }
}
