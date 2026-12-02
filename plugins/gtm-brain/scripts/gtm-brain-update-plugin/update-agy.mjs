#!/usr/bin/env node
// update.mjs for Antigravity (lib/host.mjs names it): refresh the installed plugin through `agy plugin`.
// No brain files or brain commits are involved, apart from --brain's rules refresh by the new version.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { isBrain as isBrainDir } from "../../lib/brain-paths.mjs";
import { pluginVersion, olderVersion, verifyRuntime } from "../../lib/plugin-runtime.mjs";
import { sourceVersion, sourceUrl } from "../../lib/plugin-source.mjs";

const args = process.argv.slice(2);
if (args[0] && !args[0].startsWith("--")) args.shift(); // MCP runner supplies its cwd.
const mode = args.shift() || "--check";
let brainArg = null;
if (args[0] === "--brain" && args[1]) { brainArg = resolve(args[1]); args.splice(0, 2); }
if (!["--check", "--update"].includes(mode) || args.length) {
  console.error("usage: update-agy.mjs [folder] --check|--update [--brain <path>]");
  process.exit(1);
}

const appDataDir = resolve(process.env.ANTIGRAVITY_APP_DATA_DIR || join(homedir(), ".gemini", "antigravity-cli"));
const cfgDir = resolve(process.env.ANTIGRAVITY_CONFIG_DIR || join(homedir(), ".gemini", "config"));
const agy = (...a) => execFileSync("agy", ["plugin", ...a], {
  encoding: "utf8",
  timeout: 120000,
  maxBuffer: 4 * 1024 * 1024,
  stdio: ["ignore", "pipe", "pipe"],
});
const installed = () => {
  const out = JSON.parse(agy("list", "--json"));
  const arr = Array.isArray(out) ? out : (out?.plugins || out?.installed || []);
  return arr.find(p => p?.name === "gtm-brain") || null;
};
const readJson = p => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const resolveProvenance = before => {
  const envSrc = process.env.GTM_BRAIN_SOURCE;
  if (envSrc) {
    return {
      type: existsSync(join(envSrc, "plugins", "gtm-brain")) || existsSync(join(envSrc, ".antigravity-plugin", "plugin.json")) ? "local" : "git",
      source: envSrc,
      ref: process.env.GTM_BRAIN_SOURCE_REF || null,
    };
  }
  const meta = readJson(join(appDataDir, "plugin_data", "gtm-brain", "source.json"));
  if (meta?.source) {
    return {
      type: meta.type || (existsSync(join(meta.source, "plugins", "gtm-brain")) || existsSync(join(meta.source, ".antigravity-plugin", "plugin.json")) ? "local" : "git"),
      source: meta.source,
      ref: meta.ref || null,
    };
  }
  const cfg = readJson(join(cfgDir, "config.json"));
  const from = cfg?.plugins?.["gtm-brain"]?.installedFrom;
  if (from) {
    const src = typeof from === "string" ? from : (from.url || from.repo || from.path || from.source || null);
    if (src) {
      return {
        type: existsSync(join(src, "plugins", "gtm-brain")) || existsSync(join(src, ".antigravity-plugin", "plugin.json")) ? "local" : "git",
        source: src,
        ref: typeof from === "object" ? (from.ref || null) : null,
      };
    }
  }
  if (before?.path) {
    const repoRoot = dirname(dirname(before.path));
    if (existsSync(join(repoRoot, "plugins", "gtm-brain", ".antigravity-plugin", "plugin.json"))) {
      return { type: "local", source: repoRoot, ref: null };
    }
  }
  if (before?.source && /github\.com|\/.+\//.test(String(before.source))) {
    const s = String(before.source);
    return {
      type: existsSync(join(s, "plugins", "gtm-brain")) || existsSync(join(s, ".antigravity-plugin", "plugin.json")) ? "local" : "git",
      source: s,
      ref: null,
    };
  }
  return null;
};

let stage = "checking the installed plugin", installationAttempted = false;
try {
  mkdirSync(appDataDir, { recursive: true });
  process.chdir(appDataDir);
  const before = installed();
  if (before && before.enabled === false) {
    throw new Error("GTM Brain is disabled. Enable it with `agy plugin enable gtm-brain` before updating.");
  }
  const prov = resolveProvenance(before);
  console.log(`GTM Brain installed version: ${before?.version || "missing"}`);
  console.log(`Source: ${prov ? (prov.type === "git" ? "Git repository" : "local checkout (no remote fetch)") : "not configured"}`);
  if (mode === "--check") {
    if (!before) throw new Error("GTM Brain is not installed. Run the update to install it from the configured source.");
    console.log("Remote not checked; this reports the installed state only.");
    stage = "checking the installed connector";
    const runtime = verifyRuntime(before.path, before.version);
    console.log(`Connector: GTM Brain ${runtime.version} starts and lists ${runtime.tools} tools.`);
  } else {
    if (!prov) throw new Error("GTM Brain has no configured source. Reinstall with `agy plugin install <path-or-url>` or set GTM_BRAIN_SOURCE.");
    stage = "checking the candidate plugin";
    let candidate = null;
    let installTarget = null;
    if (prov.type === "local") {
      const candidateRoot = existsSync(join(prov.source, ".antigravity-plugin", "plugin.json"))
        ? prov.source
        : join(prov.source, "plugins", "gtm-brain");
      candidate = pluginVersion(candidateRoot);
      if (olderVersion(candidate, before?.version)) {
        throw new Error(`The source version ${candidate} is older than installed ${before.version}. Update stopped; check the configured source.`);
      }
      verifyRuntime(candidateRoot, candidate);
      installTarget = candidateRoot;
    } else {
      const remote = sourceVersion({ type: "git", source: prov.source, ref: prov.ref, codexHome: appDataDir });
      if (remote.version && olderVersion(remote.version, before?.version)) {
        throw new Error(`The source version ${remote.version} is older than installed ${before.version}. Update stopped; check the configured source.`);
      }
      if (remote.version) console.log(`Source version: ${remote.version}.`);
      else console.log(`Source not reachable to compare (${remote.error}); attempting install from configured source.`);
      candidate = remote.version || null;
      installTarget = sourceUrl(prov.source);
    }
    stage = "installing the refreshed plugin";
    installationAttempted = true;
    agy("install", installTarget);
    stage = "verifying the installed plugin";
    const after = installed();
    if (!after || after.enabled === false) {
      throw new Error("The refreshed plugin is not installed and enabled.");
    }
    if (candidate && after.version !== candidate) {
      throw new Error("Antigravity did not install the checked candidate version. Check the source and retry the update.");
    }
    const runtime = verifyRuntime(after.path, after.version);
    console.log(`GTM Brain refreshed: ${before?.version || "missing"} -> ${after.version}.`);
    console.log(`Connector: GTM Brain ${runtime.version} starts and lists ${runtime.tools} tools.`);
    if (brainArg) {
      if (!isBrainDir(brainArg)) console.log(`${brainArg} is not a brain, rules not refreshed.`);
      else {
        console.log("Refreshing this brain's rules with the new version:");
        const up = spawnSync("bash", [join(after.path, "scripts/gtm-brain-upgrade/upgrade.sh"), brainArg], { cwd: brainArg, encoding: "utf8", timeout: 120000 });
        process.stdout.write(up.stdout || "");
        if (/^not upgraded yet:/m.test(up.stdout || "")) console.log("The brain was left as it is. The question above waits for the new session: the plugin running in this one is still the old one, so ask it there and call upgrade_brain with confirm: true only on yes.");
        if (up.status !== 0) console.log(`The rules were not refreshed (${(up.stderr || "").trim().split("\n")[0] || `exit ${up.status}`}). Say: refresh the rules.`);
      }
    }
    console.log("Start a new Antigravity session in this folder (or restart Antigravity) to load the refreshed plugin. Brain files were not changed; continue your work without running setup again.");
  }
} catch (error) {
  // agy stderr can contain repository credentials. Report the stage and exit status only.
  const detail = error.status !== undefined || error.code ? `Antigravity command failed (${error.status ?? error.code}). Check access and retry when resolved.` : error.message;
  console.error(`GTM Brain update stopped while ${stage}: ${detail}`);
  if (installationAttempted) console.error("The installation is not verified. Retry the update from the configured source; do not remove the plugin or run brain setup again.");
  process.exitCode = 1;
}
