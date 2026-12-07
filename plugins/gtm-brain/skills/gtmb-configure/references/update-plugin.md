# GTM Brain: Update the plugin

Keep authored brain content in English. Preserve names, source quotes and the exact approval token `APPROVE`.


The person stays in the assistant app. Run the update for them; do not ask them to open a
terminal or paste commands. This works without a company brain in the current folder.

## Refresh an existing brain

For "upgrade the brain", "refresh the rules", or "update AGENTS.md", read
[brain refresh](upgrade.md) and use `upgrade_brain`. This does not update the
plugin installation.

An update run from a brain refreshes that brain too: call `update_plugin` with `mode: update`
and `brain` set to the brain folder of this chat. After a verified install, the new version's
upgrader refreshes its rules and migrations and prints its report; pass the report on in a few
lines (why the rules changed, what moved, what was added, what stays), then the restart line. Without a brain in this
chat, omit `brain`; other brains refresh unedited recent rules when next opened (older or edited rules get a one-line offer instead).

## Check or update

During unfinished onboarding, save its accepted choices and next action before updating, following [continuation](../../gtmb-start/references/continuation.md). Do this while the current tools still work. A missing connector may prevent saving; use the honest prepared-prompt fallback in that reference.

Call the GTM Brain tool `update_plugin` with `mode: check` for a status request, or
`mode: update` when the person asks to update. An update request already authorizes the
update; do not ask again. Let the host app handle any execution permissions it requires.

The tool checks the configured `gtm-brain` marketplace and installed plugin. For a Git source,
it refreshes that marketplace, checks that the candidate connector starts and lists its tools,
re-installs `gtm-brain@gtm-brain`, and checks the installed connector against that candidate version.
An older source version stops before installation. A broken candidate leaves the existing
installation in place. A missing registered cache can be repaired by the same update.
For a local source, it refreshes the plugin from that checkout and says so. It preserves
the configured repository and branch; it never switches a development install to master.

A newer version is noticed by itself: the chat start runs `check-version.mjs` in the
background at most once a day, and when the source holds a newer plugin the opening lines say
`GTM Brain UPDATE available` and the dashboard shows the available version under Admin. Offer the update once in one line then; never start it without a yes.

Check mode reports the installed version, source and whether its connector can start. It does not fetch the remote,
so do not claim the plugin is up to date or that a new release is available from that result.
The version alone also cannot prove whether a refresh changed files.

## Missing tools or an interrupted update

Do not diagnose every missing connector as a restart problem. Through the shell tool,
on Codex inspect `codex plugin marketplace list --json` and
`codex plugin list --marketplace gtm-brain --json`; on Claude Code inspect
`claude plugin marketplace list --json` and `claude plugin list --json`; on Antigravity inspect
`agy plugin list --json`. Reuse the configured source and branch.

- If the installed version's files exist, on Codex run its `update.mjs --check` in
  `$CODEX_HOME/plugins/cache/gtm-brain/gtm-brain/<installed version>` (`~/.codex` when `CODEX_HOME` is
  unset; on Claude Code run `update-claude.mjs --check` from `installPath` in `claude plugin list --json`;
  on Antigravity run `update-agy.mjs --check` from `path` in `agy plugin list --json`).
  Use the version returned by the host, not the highest directory name. A successful
  check plus missing chat tools calls for an app restart (or `/reload-plugins` on Claude Code, or a new session on Antigravity); it does not call for reinstalling.
- If files are missing or the check fails, carry out the requested update. If `update_plugin`
  cannot run, refresh the configured Git marketplace: on Codex with
  `codex plugin marketplace upgrade gtm-brain` (on Claude Code, `claude plugin marketplace update gtm-brain`;
  on Antigravity, re-run `agy plugin install <source-url>`; skip for a local source).
  Its reported `root` (or `installLocation` on Claude Code, `path` on Antigravity) contains
  `plugins/gtm-brain/scripts/gtm-brain-update-plugin/update.mjs` (`update-claude.mjs` on Claude Code, `update-agy.mjs` on Antigravity); run that script with
  `--update` so the same candidate and installed checks apply.
- The configured release must contain that updater. If it is missing, report the incomplete
  source and stop before installation. Missing source configuration needs the installation flow.

These are shell operations with native execution permissions. Do not remove the plugin,
delete its cache, switch its source, or re-run brain setup as a repair. A restart alone
cannot restore missing files. If a retry fails, report its stage instead of looping.

## Finish in the app

Report the before and after versions and whether the source was Git or a local checkout.
After successful verification, give at most two numbered actions: on Codex, quit and reopen Codex; then open the prepared chat in the same folder and press Send (on Claude Code, run `/reload-plugins` or start a new session in the same folder; on Antigravity, start a new session in the same folder). For unfinished onboarding use the saved progress and resume link from [continuation](../../gtmb-start/references/continuation.md). Do not ask them to type a continuation command or give a second checklist unless the link fails. A version change can remove the old cache
folder while the running app still holds its registration. The standalone connector check
proves the installation can start; it does not reload this chat's tools. A new chat alone
is not a reliable activation step. Continue the existing work after restart without setup.
Do not restart the app yourself or call brain migration tools from the old running server.

If they also requested a brain upgrade, tell them to continue with the [brain-refresh procedure](upgrade.md) after
restarting. Plugin updates do not edit company memories, contexts, or workplace settings.

Existing brains stay in place across consecutive releases. New workflows arrive in the
plugin; refreshing the brain also updates its persistent rules. Offer that refresh as the next step after restart, without
re-running onboarding. The refresh backs up the old files and preserves customized rules
for review instead of silently replacing them.

On failure, report the failed stage and stop. An installation failure after a successful
marketplace refresh is a partial update, not success. Do not remove the plugin, change its
source, or reset a checkout as a repair. Missing host CLI or missing marketplace configuration
needs the installation flow; never guess a repository or branch.
