#!/usr/bin/env node
// connect: for every tool in brain/admin.md, is its official Codex plugin installed and enabled?
//   node connect.mjs <root> --check            report per tool; writes work/tools.json (personal, ignored)
//   node connect.mjs <root> --mark <tool> ok|fail "<note>"   record the read test result the model performed
//   node connect.mjs <root> --skip <tool> [<tool>...]      the person declined this connection: never offered again
// Tools are matched against the live catalog, not a table kept here:
//   - `codex plugin list` says which plugins exist in each marketplace and which are installed;
//   - Codex's own cache of the remote catalog (~/.codex/cache/remote_plugin_catalog/*.json, refreshed by
//     the app) carries the display names, so "Wispr Flow" finds the app-... plugin that has that name.
// Installing one: codex plugin add <id>@<marketplace>, then sign in when the app asks.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SHORT } from "../../lib/pointers.mjs";   // the connector short forms, shared with source kinds
import { host, CHAT_KINDS } from "../../lib/host.mjs";
import { workDir } from '../../lib/brain-paths.mjs';
const lib = await import(new URL("../../lib/brain.mjs", import.meta.url));
const args = process.argv.slice(2); const root = args[0] && !args[0].startsWith("--") ? args.shift() : ".";
const admin = lib.readAdmin(root); if (!admin) { console.error("no brain here"); process.exit(1); }
const key = t => t.toLowerCase().replace(/\s*\(.*\)\s*$/, "").trim();
// A name the model passes as a plugin id (google-calendar) finds the entry the check wrote (google calendar).
const flatName = s => String(s || "").toLowerCase().replace(/\s*\(.*\)\s*$/, "").replace(/[^a-z0-9]/g, "");
const entryKey = (state, t) => Object.keys(state).find(k => k === key(t)) || Object.keys(state).find(k => [k, state[k] && state[k].plugin, state[k] && state[k].tool].some(x => x && flatName(x) === flatName(t))) || key(t);
const wf = join(workDir(root), "tools.json"); mkdirSync(workDir(root), { recursive: true });
let state = {}; try { state = JSON.parse(readFileSync(wf, "utf8")); } catch {}
// A twin written by a skip or test under the plugin id (google-calendar beside google calendar, 0.33.9 and earlier):
// its decline or test result moves to the real entry and the twin goes, so the page lists the tool once.
for (const k of Object.keys(state)) {
  const twin = state[k]; if (!twin || twin.plugin || twin.mcp) continue;
  const to = Object.keys(state).find(o => o !== k && [o, state[o] && state[o].plugin, state[o] && state[o].tool].some(x => x && flatName(x) === flatName(k)));
  if (!to) continue;
  const { tool, status, ...carried } = twin; state[to] = { ...state[to], ...carried }; delete state[k];
}

if (args[0] === "--skip") {
  const names = args.slice(1).filter(Boolean); if (!names.length) { console.error("--skip needs a tool name"); process.exit(1); }
  for (const t of names) { const k = entryKey(state, t); state[k] = { ...(state[k] || { tool: t, status: "not checked" }), declined: true, declined_at: new Date().toISOString() }; }
  writeFileSync(wf, JSON.stringify(state, null, 1)); console.log(`${names.join(", ")}: declined; not offered again (say "connect ${names[0]}" to change your mind)`); process.exit(0);
}

// A successful call in chat counts as the read test (--used; the model calls mark_tool, ALL-211). The server is the
// tool itself (mcp__attio__...) or Codex's connector bus, whose tool names start with the app
// (mcp__codex_apps__attio_whoami, gmail.search_emails): the longest tool key or plugin id that the
// call name starts with wins. Only an installed, not yet tested tool is written; nothing else moves.
if (args[0] === "--used") {
  const [server, name] = args.slice(1); const flat = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const serverNames = [server];
  if (server && server !== "codex_apps") {
    for (let i = server.indexOf("_"); i >= 0; i = server.indexOf("_", i + 1)) {
      const stripped = server.slice(i + 1);
      if (stripped) serverNames.push(stripped);
    }
  }
  const heads = server === "codex_apps" ? [flat(name)] : serverNames.map(flat).filter(Boolean);
  const match = Object.entries(state).map(([k, s]) => ({ k, s, id: [flat(k), flat(s && s.plugin)].filter(x => x.length >= 3).sort((a, b) => b.length - a.length).find(x => heads.some(h => server === "codex_apps" ? h.startsWith(x) : h === x)) })).filter(m => m.id).sort((a, b) => b.id.length - a.id.length)[0];
  if (!match || match.s.status !== "installed" || match.s.test === "ok") process.exit(0);
  state[match.k] = { ...match.s, test: "ok", note: `used in chat: ${name}`, at: new Date().toISOString() };
  writeFileSync(wf, JSON.stringify(state, null, 1));
  const { requestDashboardRefresh } = await import(new URL("../../lib/dashboard-refresh.mjs", import.meta.url));
  requestDashboardRefresh(root, fileURLToPath(new URL("../gtm-brain-render/render.mjs", import.meta.url)));
  console.log(`${match.s.tool}: read test ok (${name})`); process.exit(0);
}

if (args[0] === "--mark") {
  // the note lands in work/tools.json, the dashboard and the chat: an error that quotes a connector's URL must not
  // carry its key there (HeyReach's key is part of its Connection URL), so a URL keeps its host only
  const { redactSecrets } = await import(new URL("../../lib/capture.mjs", import.meta.url));
  const [tool, result, ...said] = args.slice(1), text = redactSecrets(said.join(" ").replace(/\b(https?:\/\/)(?:[^\s\/@]*@)?([^\s\/?#]+)[^\s"'<>)\]]*/gi, "$1$2")), note = text ? [text] : [];
  const k = entryKey(state, tool); const { declined, declined_at, ...was } = state[k] || {};
  // a test result is the person changing their mind about a tool they had declined: it is offered again
  state[k] = { ...was, tool: was.tool || tool, status: was.status || "not checked", test: result, note: note.join(" "), at: new Date().toISOString() };
  writeFileSync(wf, JSON.stringify(state, null, 1)); console.log(`${tool}: ${result}${note.length ? " · " + note.join(" ") : ""}${declined ? " (no longer declined)" : ""}`); process.exit(0);
}

/* ---------- the catalog: every plugin & MCP connector the host knows, with install state and display name ---------- */
const h = host();
const { listed, pluginListed, mcpListed, mcpLive, timedOut, listError, catalogAt, hasCatalogNote, plugins, officialMarketplaces, devIds, mcpServers, serverName, mcpEntry, texts: cTexts } = await h.connectors({ root });
if (listError) console.error(listError);

/* ---------- matching a tool name to a plugin ---------- */
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
// short forms people write that are not the plugin's name; the catalog still decides whether the plugin exists
const candidates = () => [...plugins.values()].filter(p => officialMarketplaces.includes(p.marketplace));
function findPlugin(tool) {
  const k = key(tool), nk = norm(k), pool = candidates();
  if (!nk) return { plugin: null, also: [] };
  const exactId = pool.find(p => norm(p.id) === nk);
  const exactName = pool.filter(p => p.display && norm(p.display) === nk);
  // An id wins unless another plugin carries the tool's exact name: "Luma" is the events app (app-...),
  // not the plugin with id luma named "Luma AI" (Artur's tools, 2026-11-11).
  if (exactId && (norm(exactId.display) === nk || !exactName.length)) return { plugin: exactId, also: [] };
  if (exactName.length) { const best = prefer(exactName, nk); return { plugin: best, also: exactName.filter(p => p !== best) }; }
  if (k in SHORT) { const p = SHORT[k] && pool.find(x => x.id === SHORT[k]); return { plugin: p || null, also: [] }; }
  // the tool name as the first words of a display name: "Apollo" -> "Apollo.io", "Todoist" -> "Todoist: To Do List"
  const words = k.split(/\s+/).map(norm).filter(Boolean);
  const starts = pool.filter(p => p.display && words.every((w, i) => norm(p.display.split(/[\s:.,/&-]+/)[i]) === w));
  if (starts.length) { const best = prefer(starts, nk); return { plugin: best, also: starts.filter(p => p !== best) }; }
  return { plugin: null, also: [] };
}
// several plugins share a name: installed first, official marketplace next, then a named id over an app-... id, then the one whose
// own name (before ":" or " - ", the store's "Name: tagline" habit) is the tool name, then the shortest
const head = s => norm(String(s || "").split(/:| - /)[0]);
const prefer = (list, nk) => [...list].sort((a, b) => (b.state === "enabled") - (a.state === "enabled") || (b.marketplace === officialMarketplaces[0]) - (a.marketplace === officialMarketplaces[0]) || a.id.startsWith("app-") - b.id.startsWith("app-") || (head(b.display) === nk) - (head(a.display) === nk) || (a.display || "").length - (b.display || "").length)[0];

/* ---------- the report ---------- */
const previous = Object.values(state);
const mcpFor = tool => {
  const k = key(tool), nk = norm(k), shortId = k in SHORT && SHORT[k] ? norm(SHORT[k]) : "";
  const exact = mcpServers.find(s => { const dn = norm(mcpEntry(s).display || ""); return norm(s) === nk || dn === nk || (shortId && (norm(s) === shortId || dn === shortId)); });
  if (exact) return exact;
  const prefix = mcpServers.find(s => norm(s).length >= 3 && nk.startsWith(norm(s)));
  if (prefix) return prefix;
  const words = k.split(/\s+/).map(norm).filter(Boolean);
  return (words.length && mcpServers.find(s => { const d = mcpEntry(s).display || ""; return d && words.every((w, i) => norm(d.split(/[\s:.,/&-]+/)[i]) === w); })) || null;
};
const rows = [];
for (const tool of admin.tools || []) {
  const { plugin: p, also } = findPlugin(tool); const prev = state[key(tool)] || {};
  const pluginStatus = !p ? "no official plugin" : p.policy === "NOT_AVAILABLE" || p.policy === "DISABLED_BY_ADMIN" ? "not available (disabled by your workspace admin)"
    : p.state === "enabled" ? "installed" : p.state === "disabled" ? "installed, disabled" : "available, not installed";
  const candidate = mcpFor(tool), candidateInfo = candidate ? mcpEntry(candidate) : null;
  const live = listed || (pluginListed && pluginStatus === "installed") || (mcpLive && !!candidate);
  let status = pluginStatus, server = null;
  if (!live) {
    status = !timedOut && prev.status && !prev.status.startsWith("not checked") ? prev.status : cTexts.listFailedStatus;
    if (mcpListed && !mcpLive && !timedOut && status !== "installed" && candidateInfo) { server = candidate; status = candidateInfo.status; }
  } else if (candidate && (pluginStatus !== "installed" || candidateInfo.kind !== "connected")) {
    server = candidate; status = candidateInfo.status;
  }
  state[key(tool)] = { ...prev, suggested: false, mcp: false, tool, plugin: server || (p ? p.id : prev.plugin || null), marketplace: p ? p.marketplace : prev.marketplace || null, display: server ? (candidateInfo?.display ?? (p ? p.display : prev.display || null)) : (p ? p.display : prev.display || null), status, ...(live ? { checked_at: new Date().toISOString() } : {}) };
  rows.push({ tool, p, also, server, serverInfo: server ? candidateInfo : null, status, test: prev.test || null, note: prev.note || "", stale: !live && !!prev.checked_at ? prev.checked_at : null });
}
/* ---------- the floor: email, calendar and the CRM are suggested even before admin.md names them ----------
   Every company has all three, and without them the brain is blind. HubSpot is the CRM the course
   gives every participant, so it is the default suggestion; Attio is suggested instead when it is the
   one installed. A decline (--skip, or the card's unchecked box) sticks to the record and is never
   offered again. When no admin tool covers one,
   the best catalog plugin is written to tools.json as a suggested candidate, so the dashboard's
   connect picker and the session status line show it from the very first check. Recomputed each
   run; disappears the moment admin.md names a tool that covers it. */
if (listed) for (const k of Object.keys(state)) if (state[k] && state[k].suggested) delete state[k];
// Connected by hand or by a plugin, and not in admin.md: on the page as they are, no APPROVE needed. Gone from config/MCP or uninstalled, gone here.
const manual = mcpListed ? mcpServers.filter(s => !(admin.tools || []).some(t => mcpFor(t) === s)) : [];
if (mcpListed) for (const k of Object.keys(state)) if (state[k] && state[k].mcp && !manual.some(s => key(s) === k)) delete state[k];
for (const s of manual) { const info = mcpEntry(s); state[key(s)] = { ...(state[key(s)] || {}), tool: state[key(s)]?.tool || info.display || serverName.get(s) || s.replace(/[-_]+/g, " ").replace(/\b\w/g, ch => ch.toUpperCase()), plugin: s, status: info.status, mcp: true, suggested: false }; }
const covered = re => rows.some(r => re.test(norm(r.tool)) || (r.p && re.test(norm(r.p.id)))) || manual.some(s => { const info = mcpEntry(s); return info.kind === "connected" && re.test(norm(info.display || s)); });
const SUGGEST = [{ re: /mail/, ids: ["gmail", "outlook-email"] }, { re: /calendar/, ids: ["google-calendar"] },
  { re: /crm|hubspot|attio|salesforce|pipedrive|zoho|freshsales|^close$|closeio|folk|nutshell/, ids: ["hubspot", "hubspot-sales", "attio"], why: p => /^hubspot/.test(p.id) ? "the CRM: the course gives you HubSpot; say so if yours is Attio" : `the CRM: ${p.display || p.id} is installed here` }];
const suggested = [];
if (listed) for (const { re, ids, why } of SUGGEST) {
  if (covered(re)) continue;
  const pool = ids.map(id => plugins.get(id)).filter(p => p && officialMarketplaces.includes(p.marketplace) && p.policy !== "NOT_AVAILABLE" && p.policy !== "DISABLED_BY_ADMIN");
  const p = pool.find(x => x.state === "enabled") || pool[0]; if (!p) continue;
  const tool = p.display || p.id;
  const status = p.state === "enabled" ? "installed" : p.state === "disabled" ? "installed, disabled" : "available, not installed";
  const prev = previous.find(x => (x.plugin === p.id && x.marketplace === p.marketplace) || key(String(x.tool || "")) === key(tool)) || {};   // a decline recorded before any check has no plugin id yet
  state[key(tool)] = { ...prev, tool, plugin: p.id, marketplace: p.marketplace, display: p.display, status, suggested: true, checked_at: new Date().toISOString() };
  suggested.push({ tool, status, p, why: typeof why === "function" ? why(p) : why, declined: !!prev.declined });
}
/* ---------- used in this brain: an installed plugin with a trace here is on the page, admin.md or not ----------
   A trace: a read test in chat (mark_tool), a memory that names it in tools or as its source, or a memory
   that mentions it by name ("pulled the guests from Luma"). Host defaults and helpers never count.
   Recomputed each run: uninstalled, it leaves the page. */
const brainText = (() => {
  const recs = lib.listContexts(root).flatMap(c => lib.effectiveMemories(lib.readMemories(root, c.slug)));
  return { recs, tools: new Set(recs.flatMap(r => [...(r.tools || []), ...(r.source || []).map(x => x && x.kind)]).filter(Boolean).map(norm)), content: recs.map(r => String(r.content || "")).join("\n") };
})();
// A plugin named with an everyday word (Sales, Sites) is in every GTM memory: a mention of it proves nothing.
const COMMON = new Set(["sales", "sites", "notes", "tasks", "calendar", "contacts", "drive", "docs", "sheets", "slides", "files", "email", "mail", "messages", "search", "maps", "news", "meetings", "forms", "chat", "teams"]);
const mentions = name => name.length >= 4 && !COMMON.has(norm(name)) && new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(brainText.content);
const used = [];
if (listed) {
  const taken = new Set([...rows.map(r => r.p && r.p.id), ...suggested.map(x => x.p.id)].filter(Boolean));
  for (const k of Object.keys(state)) if (state[k] && state[k].used) delete state[k].used;
  for (const p of candidates()) {
    if (p.state !== "enabled" || taken.has(p.id) || devIds.has(p.id) || p.policy === "INSTALLED_BY_DEFAULT") continue;
    const name = p.display || p.id, k = entryKey(state, name), prev = state[k] || {};
    const why = prev.test ? "used in chat" : [p.id, name].some(x => brainText.tools.has(norm(x))) ? "a memory came from it" : mentions(name) ? "mentioned in a memory" : null;
    if (!why) continue;
    state[k] = { ...prev, tool: prev.tool || name, plugin: p.id, marketplace: p.marketplace, display: p.display, status: "installed", used: why, suggested: false, mcp: false, checked_at: new Date().toISOString() };
    used.push({ tool: state[k].tool, why });
  }
}
/* Read through its HTTP API with a key the person pasted (ZYNT's setup), no plugin and no MCP server: on the page
   once a read test was recorded (mark_tool) and a memory names it in tools or as its source. A failed test stays
   visible as failed, so a key that expired never reads as connected. */
// recomputed below; dropped here so a read test recorded since the last run counts, also when the plugin list failed
for (const k of Object.keys(state)) if (state[k] && state[k].used === "a note came from it") delete state[k].used;
for (const k of Object.keys(state)) {
  const s = state[k]; if (!s || s.plugin || s.mcp || s.suggested || s.used || !s.test || s.test === "skip") continue;
  if (![k, s.tool].some(x => brainText.tools.has(norm(x)))) continue;
  state[k] = { ...s, status: "installed", api: true, used: "read through its API" };
  if (!used.some(u => norm(u.tool) === norm(s.tool))) used.push({ tool: s.tool, why: "read through its API" });
}
/* A tool with no plugin, no remote MCP server and no read test (a local MCP server the host runs; GTM Brain never sees
   another server's calls): on the page once a note names it in tools and cites a record of its own kind, so the
   data came from it. A note the person told about it cites them, not the tool, and does not count. A failed read
   test stays on the page as failed; a declined tool stays off. Recomputed each run.
   Only the notes of the person on this machine count: this file is this machine's list, and a teammate's note
   arrives with a pull and proves their connection, not one here. A tool the host has a plugin for follows the
   plugin's state above (installed or not), never a note. */
const CHAT = new Set([...CHAT_KINDS, "user", "memory", "file", "url", "web", "document", "manual", "person"]);
const me = lib.currentPerson(root);
for (const r of me ? brainText.recs.filter(r => (r.authors || []).includes(me)) : []) for (const t of r.tools || []) {
  // the server, not its tool: notes spell it server.tool, server:tool or server/tool, and one server is one row
  const base = String(t).split(/[.:/]/)[0].trim(), nb = norm(base);
  if (nb.length < 3 || COMMON.has(nb) || devIds.has(base.toLowerCase()) || findPlugin(base).plugin) continue;
  if (!(r.source || []).some(s => s && !CHAT.has(String(s.kind || "").toLowerCase()) && norm(s.kind).length >= 3 && (nb.startsWith(norm(s.kind)) || norm(s.kind).startsWith(nb)))) continue;
  const k = entryKey(state, base), s = state[k] || {};
  if (s.plugin || s.mcp || s.used || s.declined || s.test === "skip" || (admin.tools || []).some(a => key(a) === k)) continue;
  state[k] = { ...s, tool: s.tool || base, status: "installed", used: "a note came from it", suggested: false, mcp: false };
  used.push({ tool: state[k].tool, why: "a note came from it" });
}
for (const k of Object.keys(state)) if (!(state[k] && (state[k].suggested || state[k].mcp || state[k].used)) && !(admin.tools || []).some(t => key(t) === k)) delete state[k]; // a tool removed from admin.md leaves the record
// a tool that came or went redraws the dashboard (a background check after a save, gtm-brain-remember)
const rowsOf = s => JSON.stringify(Object.entries(s || {}).map(([k, v]) => [k, v && v.status, v && v.test, v && v.used]).sort());
let before = null; try { before = rowsOf(JSON.parse(readFileSync(wf, "utf8"))); } catch {}
writeFileSync(wf, JSON.stringify(state, null, 1));
if (before !== null && before !== rowsOf(state)) { const { requestDashboardRefresh } = await import(new URL("../../lib/dashboard-refresh.mjs", import.meta.url)); requestDashboardRefresh(root, fileURLToPath(new URL("../gtm-brain-render/render.mjs", import.meta.url))); }
console.log(`tools in admin.md: ${rows.length}${listed ? "" : cTexts.listFailedHeader}${hasCatalogNote ? (catalogAt ? ` · catalog as of ${lib.localDateTime(catalogAt)}` : cTexts.noCatalog) : ""}`);
for (const r of rows) {
  console.log(`- ${r.tool.padEnd(22)} ${r.status.padEnd(26)}${r.stale ? ` (as of ${lib.localDateTime(r.stale)})` : ""}${r.p && r.p.display && norm(r.p.display) !== norm(key(r.tool)) ? ` plugin "${r.p.display}"` : ""}${r.test ? ` read test: ${r.test}${r.note ? " (" + r.note + ")" : ""}` : ""}`);
  if (r.status === "available, not installed" && r.p) console.log(`    ${cTexts.installCmd(r.p)}`);
  if (r.also.length) console.log(`    also matches: ${r.also.map(p => `"${p.display}" (${p.id})`).join(", ")}; say which if the first is not it`);
  if (r.status === "no official plugin") console.log(`    fallback: export or paste; the context rule should say so`);
  if (r.server && r.serverInfo && r.serverInfo.kind !== "connected") console.log(`    ${cTexts.loginCmd(r.server, r.serverInfo)}`);
}
// installed official plugins that admin.md does not mention: offer to add them. Host defaults
// (installed by default) and developer plugins are left out; they are not a GTM person's tools.
const known = new Set(rows.map(r => r.p && r.p.id).filter(Boolean));
const extra = listed ? candidates().filter(p => p.state === "enabled" && !known.has(p.id) && !used.some(u => norm(u.tool) === norm(p.display || p.id)) && !devIds.has(p.id) && p.policy !== "INSTALLED_BY_DEFAULT" && !mcpServers.some(m => norm(p.display).startsWith(norm(m)) || norm(mcpEntry(m).display || "").startsWith(norm(p.display)))).map(p => p.display || p.id) : [];
if (used.length) console.log(`\nused in this brain, on the dashboard, not in admin.md tools: ${used.map(u => `${u.tool} (${u.why})`).join(", ")}. Offer once to add them to the company profile (gtmb-configure workplace-change procedure).`);
if (extra.length) console.log(`\n${cTexts.extraInstalled(extra)}`);
for (const s of manual.filter(s => mcpEntry(s).kind === "needs_auth")) console.log(`\nnot signed in: ${state[key(s)].tool}. ${cTexts.loginCmd(s, mcpEntry(s))}`);
for (const s of manual.filter(s => !["connected", "needs_auth"].includes(mcpEntry(s).kind))) {
  const info = mcpEntry(s);
  console.log(`\n${info.status}: ${state[key(s)].tool}${info.repairLine ? `. ${info.repairLine}` : ""}`);
}
const connected = manual.filter(s => mcpEntry(s).kind === "connected");
if (connected.length) console.log(`\nconnected as MCP servers, not in admin.md tools: ${connected.map(s => state[key(s)].tool).join(", ")}. They are on the dashboard already; offer once to add them to the company profile (gtmb-configure workplace-change procedure).`);
for (const s of suggested) {
  if (s.declined) { console.log(`\ndeclined earlier: ${s.tool} (not offered again unless they ask)`); continue; }
  console.log(`\nsuggested (${s.why || "the pulse of the company"}, not yet in admin.md): ${s.tool}  ${s.status}`);
  if (s.status === "available, not installed") console.log(`    ${cTexts.installCmd(s.p)}`);
}
const ready = rows.filter(r => r.status === "installed").length;
console.log(`\n${ready} of ${rows.length} connected. Status line: ${rows.map(r => `${key(r.tool)} ${r.status === "installed" ? (r.test === "ok" ? "●" : "○") : "✕"}`).join("  ")}`);
