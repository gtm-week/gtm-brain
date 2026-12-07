#!/usr/bin/env node
// update.mjs for Antigravity (lib/host.mjs names it): refresh the installed plugin through `agy plugin`.
// No brain files or brain commits are involved, apart from --brain's rules refresh by the new version.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { host } from "../../lib/host.mjs";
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

const { plugin } = host();
const appDataDir = resolve(plugin.home());
const agy = (...a) => execFileSync("agy", ["plugin", ...a], {
  encoding: "utf8",
  timeout: 120000,
  maxBuffer: 4 * 1024 * 1024,
  stdio: ["ignore", "pipe", "pipe"],
});

let stage = "checking the installed plugin", installationAttempted = false;
try {
  mkdirSync(appDataDir, { recursive: true });
  process.chdir(appDataDir);
  const before = plugin.installedPlugin();
  if (before && before.enabled === false) {
    throw new Error("GTM Brain is disabled. Enable it with `agy plugin enable gtm-brain` before updating.");
  }
  const prov = plugin.marketplace(before);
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
      if (before?.path && existsSync(before.path) && existsSync(candidateRoot) &&
          realpathSync(before.path) === realpathSync(candidateRoot)) {
        throw new Error("The source points to the installed copy. Set GTM_BRAIN_SOURCE to the original checkout or Git URL.");
      }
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
      else console.log("Source not reachable to compare; attempting install from configured source.");
      candidate = remote.version || null;
      installTarget = prov.target || sourceUrl(prov.source);
    }
    stage = "installing the refreshed plugin";
    installationAttempted = true;
    agy("install", installTarget);
    stage = "verifying the installed plugin";
    const after = plugin.installedPlugin();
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
