#!/usr/bin/env bash
# Install or refresh the gtm-brain plugin into Codex from this checkout, without GitHub.
# First run: switches the "gtm-brain" marketplace to this folder. Every run: refreshes the cached
# copy. Then start a new chat in Codex (loads skills, hooks and the MCP server per session);
# quit and reopen the app only if stale skills linger.
#   ./scripts/dev-install.sh --claude   the same for Claude Code: a local marketplace loads in place, so edits
#                                       apply at the next session start or /reload-plugins (no hook trust step).
#   ./scripts/dev-install.sh --agy      the same for Antigravity (`agy plugin install` from this checkout).
set -eu
R="$(cd "$(dirname "$0")/.." && pwd)"
# the checkout's own git hooks: tests and the harness bench before a push to main
if [ "$(git -C "$R" config --get core.hooksPath || true)" != "scripts/hooks" ]; then
  git -C "$R" config core.hooksPath scripts/hooks
fi
if [ "${1:-}" = "--agy" ]; then
  AGY_DATA="${ANTIGRAVITY_APP_DATA_DIR:-$HOME/.gemini/antigravity-cli}"
  AGY_CFG="${ANTIGRAVITY_CONFIG_DIR:-$HOME/.gemini/config}"
  if [ -f "$AGY_CFG/mcp_config.json" ]; then
    node -e '
      const fs = require("node:fs");
      try {
        const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
        const servers = cfg?.mcpServers && typeof cfg.mcpServers === "object" ? cfg.mcpServers : {};
        const hit = Object.entries(servers).some(([k, v]) => {
          if (k === "gtm_brain" || k === "gtm-brain") return true;
          const cmd = [v?.command, ...(Array.isArray(v?.args) ? v.args : [])].join(" ");
          return cmd.includes("gtm-brain/server/server.mjs");
        });
        if (hit) console.error("Warning: standalone gtm_brain MCP server found in mcp_config.json; remove it to avoid duplicate servers: agy mcp remove gtm_brain");
      } catch {}
    ' "$AGY_CFG/mcp_config.json"
  fi
  agy plugin install "$R/plugins/gtm-brain"
  mkdir -p "$AGY_DATA/plugin_data/gtm-brain"
  node -e 'require("node:fs").writeFileSync(process.argv[1], JSON.stringify({ type: "local", source: process.argv[2] }, null, 2) + "\n")' "$AGY_DATA/plugin_data/gtm-brain/source.json" "$R"
  agy plugin validate "$R/plugins/gtm-brain" --json >/dev/null || true
  echo "Now start a new Antigravity session in your brain folder."
  exit 0
fi
if [ "${1:-}" = "--claude" ]; then
  src="$(claude plugin marketplace list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const m=JSON.parse(s);const x=(Array.isArray(m)?m:m.marketplaces||[]).find(x=>x.name==="gtm-brain");console.log(x?.path||x?.source?.path||x?.installLocation||"")}catch{console.log("")}})')"
  if [ "$src" != "$R" ]; then
    echo "claude marketplace gtm-brain -> $R (was: ${src:-none})"
    claude plugin uninstall gtm-brain@gtm-brain >/dev/null 2>&1 || true
    claude plugin marketplace remove gtm-brain >/dev/null 2>&1 || true
    claude plugin marketplace add "$R" >/dev/null
  fi
  claude plugin install gtm-brain@gtm-brain 2>&1 | tail -1
  echo "Now start a new Claude Code session (or run /reload-plugins in an open one)."
  exit 0
fi
src="$(codex plugin marketplace list 2>/dev/null | awk '$1=="gtm-brain"{print $2}')"
if [ "$src" != "$R" ]; then
  echo "marketplace gtm-brain -> $R (was: ${src:-none})"
  codex plugin remove gtm-brain@gtm-brain >/dev/null 2>&1 || true
  codex plugin marketplace remove gtm-brain >/dev/null 2>&1 || true
  codex plugin marketplace add "$R" >/dev/null
fi
before="$(ls ~/.codex/plugins/cache/gtm-brain/gtm-brain/ 2>/dev/null | tr '\n' ' ')"
codex plugin add gtm-brain@gtm-brain | tail -1
after="$(ls ~/.codex/plugins/cache/gtm-brain/gtm-brain/ 2>/dev/null | tr '\n' ' ')"
# A new version is a new cache folder and the old one is gone: a running app still points at it and
# its MCP server cannot start, so the skills say the tools are missing. Only a restart fixes that.
if [ "$before" != "$after" ]; then echo "The version changed ($before-> $after): QUIT AND REOPEN the Codex app, then start a new chat."; else echo "Now start a new chat in Codex (quit and reopen the app only if old skills linger)."; fi
