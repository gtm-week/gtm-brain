// User skills: a person's own Codex skills, kept in the brain's .agents/skills and shared with the brain.
// Codex reads .agents/skills from the chat's folder up to the repo root and follows symlinked skill
// folders (https://learn.chatgpt.com/docs/build-skills, read 2026-09-16); the plugin updater never
// touches a brain, so these survive updates. This file is the format; the script and the hook go through it.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, lstatSync, readlinkSync, symlinkSync, unlinkSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { gitExcludePath, handleFor, readProjects } from "./brain.mjs";
import { host, PROJECT_SKILL_DIRS } from "./host.mjs";

export const SKILLS_DIR = ".agents/skills";
// Since 0.36 a skill made in a brain is named gtmb-<name>, like the shipped ones; skills made before keep their names.
export const PREFIX = "gtmb-";
const ours = id => id.startsWith(PREFIX) || id.startsWith("gtm-brain-") || id.startsWith("gtm-os-");
export const DESCRIPTION_MAX = 200;
// The keys Codex's own validator accepts (skill-creator/scripts/quick_validate.py, Codex 0.153).
export const ALLOWED_FRONTMATTER = ["name", "description", "license", "allowed-tools", "metadata"];
export const HEADER_LINE = "Made with GTM Brain. This skill lives in the brain's .agents/skills folder, travels with the brain, and shows in Codex after the app is quit and reopened.";
const PLUGIN = fileURLToPath(new URL("../", import.meta.url));

export const skillsDir = root => join(root, ".agents", "skills");
export function shippedSkillIds(pluginRoot = PLUGIN) {
  return readdirSync(join(pluginRoot, "skills")).filter(id => existsSync(join(pluginRoot, "skills", id, "SKILL.md"))).sort();
}
export function skillId(title) { const s = handleFor(String(title || "")); return ours(s) ? s : PREFIX + s; }

/* A skill file's frontmatter: key: value, key: | blocks, and one level of nested map (metadata). */
export function readSkillFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/); if (!m) return { fm: {}, body: text };
  const fm = {}; const lines = m[1].split("\n");
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z_][\w-]*):\s*(.*)$/); if (!kv) continue;
    const key = kv[1], v = kv[2].trim();
    if (v === "|" || v === ">") { const block = []; while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) block.push(lines[++i].trim()); fm[key] = block.join(" "); continue; }
    if (v === "") { const map = {}; while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) { const n = lines[++i].match(/^\s+([\w-]+):\s*(.*)$/); if (n) map[n[1]] = unquote(n[2].trim()); } fm[key] = map; continue; }
    fm[key] = unquote(v);
  }
  return { fm, body: text.slice(m[0].length) };
}
const unquote = v => (/^".*"$/.test(v) || /^'.*'$/.test(v)) ? v.slice(1, -1) : v;
const quote = v => JSON.stringify(String(v));

export function validateSkill(root, { id, description, keys = [] }, { pluginRoot = PLUGIN } = {}) {
  if (!/^(?:gtmb|gtm-(?:brain|os))-[a-z0-9][a-z0-9-]*$/.test(id || "")) return `the name must be gtmb- followed by lowercase letters, digits and hyphens; got ${id || "(nothing)"}`;
  const shipped = shippedSkillIds(pluginRoot); if (shipped.includes(id.replace(/^gtm-(?:os|brain)-/, PREFIX))) return `${id} is a shipped GTM Brain skill; pick another name (taken: ${shipped.join(", ")})`;
  if (id.length > 64) return `${id} is longer than 64 characters`;
  const d = String(description || "").trim(); if (!d) return "a description is needed: one English sentence saying what the skill does and when it applies";
  if (d.length > DESCRIPTION_MAX) return host().texts.skillDescTooLong(d.length, DESCRIPTION_MAX);
  const bad = keys.filter(k => !ALLOWED_FRONTMATTER.includes(k)); if (bad.length) return host().texts.skillBadFrontmatter(bad, ALLOWED_FRONTMATTER);
  return null;
}

export function renderSkillMd({ id, title, description, body, by, version }) {
  const created = new Date().toISOString().slice(0, 10);
  return `---\nname: ${id}\ndescription: ${quote(description.trim())}\nmetadata:\n  short-description: ${quote(title)}\n  gtm-brain: ${quote(version || "")}\n  created: ${created}\n  by: ${quote(by || "")}\n---\n\n# GTM Brain skill: ${title}\n\n${host().texts.skillHeaderLine()}\n\n${String(body || "").trim()}\n`;
}
export function renderOpenaiYaml({ title, description }) {
  return `interface:\n  display_name: ${quote("GTM Brain: " + title)}\n  short_description: ${quote(description.trim().slice(0, 80))}\n`;
}

/* The host's own personal skills on this machine: the person's alone, never seen or updated by GTM Brain.
   Listed so "list my skills" can say which kind a skill is; nothing here reads or writes them. */
export function personalSkillIds(home = process.env.HOME || homedir()) {
  const dir = join(home, host().projectSkillsDir); if (!existsSync(dir)) return [];
  try { return readdirSync(dir).filter(id => !id.startsWith(".") && existsSync(join(dir, id, "SKILL.md"))).sort(); } catch { return []; }
}

export function listUserSkills(root) {
  const dir = skillsDir(root); if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(id => ours(id) && existsSync(join(dir, id, "SKILL.md"))).sort().map(id => {
    const { fm, body } = readSkillFrontmatter(readFileSync(join(dir, id, "SKILL.md"), "utf8"));
    const meta = fm.metadata || {};
    const title = meta["short-description"] || (body.match(/^# (?:GTM (?:Brain|OS) skill: )?(.+)$/m) || [])[1] || id.replace(/^gtm-(?:brain|os)-/, "");
    return { id, title, description: String(fm.description || ""), created: meta.created || null, by: meta.by || null, path: join(dir, id) };
  });
}

export function writeUserSkill(root, { id, title, description, body, by, version }) {
  const dir = join(skillsDir(root), id); mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), renderSkillMd({ id, title, description, body, by, version }));
  writeFileSync(join(dir, "agents", "openai.yaml"), renderOpenaiYaml({ title, description }));
  return dir;
}

/* Symlinks into linked projects: Codex scans each project's own .agents/skills, so the brain's skills
   are linked there by absolute path. Machine-specific, never in the brain. A project inside the brain
   folder inherits skills only when no independent repository separates it from the brain.
   Each host's discovery directory comes from host.mjs. */
const insideBrain = (root, path) => {
  try {
    const parent = realpathSync(root); let dir = realpathSync(path);
    if (!dir.startsWith(parent + sep)) return false;
    for (; dir !== parent; dir = dirname(dir)) if (existsSync(join(dir, ".git"))) return false;
    return true;
  } catch { return false; }
};
const outsideProjects = root => readProjects(root).filter(p => !insideBrain(root, p.path) && existsSync(p.path));
const lstatExists = p => { try { lstatSync(p); return true; } catch { return false; } };
const isOurLink = (path, root) => {
  try {
    if (!lstatSync(path).isSymbolicLink()) return false;
    const target = resolve(dirname(path), readlinkSync(path)), store = skillsDir(root);
    if (target.startsWith(store + sep)) return true;
    try { return target.startsWith(realpathSync(store) + sep); } catch { return false; }
  } catch { return false; }
};
/* A linked folder or mirrored host skills dir may sit in a git repo: the skill links are this machine's,
   never its history, so each one is listed in that repo's own .git/info/exclude (local, uncommitted, shared by
   its worktrees). Lines already there, by hand or by a pattern, are left alone. Never fails a link. */
function excludeLink(path) {
  try {
    const dir = resolve(path, ".."), top = execFileSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const file = gitExcludePath(dir); if (!top || !file) return;
    const line = "/" + relative(realpathSync(top), join(realpathSync(dir), path.split(sep).pop())).split(sep).join("/");
    const text = existsSync(file) ? readFileSync(file, "utf8") : "";
    if (text.split("\n").includes(line)) return;
    try { execFileSync("git", ["-C", top, "check-ignore", "-q", "--no-index", line.slice(1)], { stdio: "ignore" }); return; } catch {}
    mkdirSync(resolve(file, ".."), { recursive: true });
    writeFileSync(file, text === "" || text.endsWith("\n") ? text + line + "\n" : text + "\n" + line + "\n");
  } catch {}
}
function ensureSkillLink(root, baseDir, id) {
  const target = join(skillsDir(root), id), path = join(baseDir, id);
  if (isOurLink(path, root) && resolve(dirname(path), readlinkSync(path)) === target) { excludeLink(path); return false; }
  if (isOurLink(path, root)) unlinkSync(path);
  if (lstatExists(path)) throw new Error(`${path} exists and is not a GTM Brain link`);
  mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path, "dir"); excludeLink(path); return true;
}
function reconcileSkillDir(root, baseDir) {
  const linked = [], removed = [], preserved = [];
  for (const s of listUserSkills(root)) {
    try { if (ensureSkillLink(root, baseDir, s.id)) linked.push(s.id); }
    catch (e) { preserved.push({ id: s.id, path: join(baseDir, s.id), error: e.message }); }
  }
  if (existsSync(baseDir)) {
    for (const id of readdirSync(baseDir)) {
      const path = join(baseDir, id);
      if (isOurLink(path, root) && !existsSync(join(skillsDir(root), id, "SKILL.md"))) { unlinkSync(path); removed.push(id); }
      else if (!isOurLink(path, root) && !preserved.some(x => x.id === id)) preserved.push({ id, path, error: `${path} is not a GTM Brain link` });
    }
  }
  return { linked, removed, preserved };
}
export function reconcileBrainSkills(root) {
  const mirror = host().skills?.mirrorToDir;
  if (!mirror) return { linked: [], removed: [], preserved: [] };
  return reconcileSkillDir(root, join(root, mirror));
}
export function unlinkSkillFromBrain(root, id) {
  const removed = [];
  for (const dir of PROJECT_SKILL_DIRS) {
    if (dir === SKILLS_DIR) continue;
    const path = join(root, dir, id);
    if (isOurLink(path, root)) { unlinkSync(path); removed.push(dir); }
  }
  return removed;
}
export function linkSkillIntoProjects(root, id) {
  const linked = [], failed = [], dir = host().projectSkillsDir;
  for (const p of outsideProjects(root)) { try { ensureSkillLink(root, join(p.path, dir), id); linked.push(p.slug); } catch (e) { failed.push({ slug: p.slug, error: e.message }); } }
  return { linked, failed };
}
export function unlinkSkillFromProjects(root, id) {
  const removed = [];
  for (const p of outsideProjects(root)) {
    let changed = false;
    for (const dir of PROJECT_SKILL_DIRS) { const path = join(p.path, dir, id); if (isOurLink(path, root)) { unlinkSync(path); changed = true; } }
    if (changed) removed.push(p.slug);
  }
  return removed;
}
export function removeProjectSkillLinks(root, path) {
  for (const dir of PROJECT_SKILL_DIRS) {
    const folder = join(path, dir); if (!existsSync(folder)) continue;
    for (const id of readdirSync(folder)) { const link = join(folder, id); if (isOurLink(link, root)) unlinkSync(link); }
  }
}
/* One project brought up to date: every brain skill linked, every dangling GTM Brain link gone. */
export function reconcileProjectSkills(root, slug) {
  const p = outsideProjects(root).find(x => x.slug === slug); if (!p || !existsSync(p.path)) return { linked: [], removed: [] };
  const { linked, removed } = reconcileSkillDir(root, join(p.path, host().projectSkillsDir));
  return { linked, removed };
}
