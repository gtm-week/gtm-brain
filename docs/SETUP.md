# Set up the standalone plugin

Use Codex, Git and Node 22.16+ or 24+ on macOS or Linux. The standalone plugin needs no team service.
For the two-company exercise on the review branch, use the [demo instructions](multiplayer/demo.md).
The version examples below refer to the current checkout. The public install follows main.

## 0. Prerequisites

- Codex CLI 0.149 or newer, signed in. In a chat, "check my machine" runs the plugin's
  `check_environment` tool: node, codex and its sign-in, git, and whether the folder is ready;
  nothing to type in a terminal. The ChatGPT desktop app works too;
  the CLI is used below because it is easier to describe.
- Node 22.16+ or 24+ (`node --version`), git.
- GTM Brain declares no Codex hooks, so there is nothing to approve after installing (a brain's
  own git pre-commit check in `.githooks` is separate). The chat start (the
  brain refresh and its opening lines) runs on a chat's first GTM Brain call, and a direct edit
  of a protected file is put back at the next chat start or save.

## 1. Install the plugin

The plugin source is public and MIT-licensed. Codex fetches the marketplace with git;
no GitHub invitation or sign-in is required to download it. GitHub authentication is
needed only if you later choose to share your own private company brain through GitHub.

```bash
codex plugin marketplace add gtm-week/gtm-brain   # straight from GitHub (verified)
codex plugin marketplace upgrade gtm-brain        # refresh an existing marketplace snapshot
codex plugin add gtm-brain@gtm-brain
codex plugin list | grep gtm-brain                                      # installed, enabled, 0.44.0
```

The [install message](../README.md#work-alone-with-the-plugin-on-main) runs these for you. The upgrade line refreshes a
marketplace snapshot that is already on the computer. The last line must show the plugin
installed and enabled. There are no hooks to approve and nothing to build. Then start a new
chat in an empty folder and send `/gtmb-start`.

The install is a snapshot of the configured branch. In the Codex app, say **"update GTM Brain"**
to use `gtmb-configure`: Codex checks the candidate connector, refreshes the plugin and
verifies the installed connector. Follow the two actions it gives you: quit and reopen Codex,
then open its prepared chat in the same folder and press Send. If onboarding is unfinished,
your saved progress and next step carry over; you do not need to type a continuation command. It keeps the
configured source and branch. Local development installs refresh from their checkout.
Company brain files are unchanged.

If a connector reports a missing plugin version, ask Codex to **"repair the GTM Brain update"**.
It checks whether the installed files need repair or the app needs a restart. Do not remove
the plugin or re-run onboarding. A version check runs in the background; installing the
update runs when requested, so it cannot interrupt a working session unannounced.

The manual equivalent for a Git marketplace is:

```bash
codex plugin marketplace upgrade gtm-brain
codex plugin add gtm-brain@gtm-brain
```

After these manual commands, run the installed `update.mjs --check` from the version reported
by `codex plugin list`, then quit and reopen Codex. The in-app update performs this check for you.

Brains you already have keep working; open one in Codex and the chat start refreshes its
git config, or say "upgrade the brain" to refresh its AGENTS.md and pre-commit hook too. The upgrade also
offers to move the brain's files into the four folders of 0.37 and asks first: see
[Updating to 0.37](../plugins/gtm-brain/MANUAL.md#updating-to-037-the-four-folders) (coming from 0.34:
[Updating to 0.35](../plugins/gtm-brain/MANUAL.md#updating-to-035)). The paths below are those of a
brain in the four folders, which is what setup makes. A brain set up
before the full-name handles (`maciej` instead of `maciej-konczal`) gets a note from upgrade:
say "change the team handles to full names" and choose APPROVE; old memories keep the old
handle, and both resolve to the same person.

To work on the plugin itself, clone the repo and install from the checkout instead; no push,
no upgrade command:

```bash
git clone git@github.com:gtm-week/gtm-brain.git && cd gtm-brain
./scripts/dev-install.sh                      # switches the marketplace to this folder and installs
./scripts/dev-install.sh                      # again after any change, then start a new chat
./scripts/dev-reset.sh                        # wipe the test brain AND refresh, to run onboarding from zero
```

`scripts/dev-reset.sh` wipes the test brain (default `~/Desktop/test-brain`, or pass a path), stops
its dashboard server, refreshes the plugin from the checkout, and leaves the folder empty
and ready. It only wipes folders it created itself (recorded in the gitignored
`.dev-brains`) or empty ones; a real brain it refuses to touch. After it runs: start a
new chat in Codex on the test folder (restart the app only if old skills linger).

Set this once in your shell; the scripts below use it:

```bash
export PLUGIN_ROOT=~/.codex/plugins/cache/gtm-brain/gtm-brain/0.44.0
```

In a chat the skills run as GTM Brain tools: you see "Remembering", "Searching the brain",
"Writing the summary", "Saving" with the plugin's icon, not shell commands. A workplace change is
applied only when you choose APPROVE in the form the `approve_change` tool shows.

## Claude Code (beta)

In Claude Code, run:

```text
/plugin marketplace add gtm-week/gtm-brain
/plugin install gtm-brain@gtm-brain
```

In the Claude desktop app, choose Add marketplace, enter
`https://github.com/gtm-week/gtm-brain.git`, click Sync and install `gtm-brain`. Then open an
empty folder, start a session and say "Set up a company brain here".

Setup, saving, briefs, questions, linked projects and APPROVE work as in Codex. What differs:

| In Claude Code | |
| --- | --- |
| Dashboard | A link you open in your browser. Defaults to Claude Desktop (Code) in **Open with**. Open Desktop (`claude://code/new`), choose the working folder, and review the prefilled prompt. The dashboard provides the full prompt to copy if needed. Choose Claude Code (terminal) for the CLI, or Codex in the header. |
| Schedules | Option A (Claude Desktop): Scheduled -> New scheduled task on the local brain folder with Automatically approve (CLI `/loop` and `CronCreate` are in-session only; cloud scheduled tasks run on fresh clones without local brain files). Option B (Linux, CLI-only, or closed app): OS `cron` or `launchd` running `scheduled-run.sh` or `daily-run.mjs` with `GTM_BRAIN_HOST=claude`, resolved `PATH` (`~/.local/bin` plus Node's bin dir), and a private log path (never `/tmp`), shown for confirmation before install |
| Tool status | Checked via `claude plugin list` and `claude mcp list` (`claude.ai` connectors and MCP servers); install with `claude plugin install`, sign in with `claude mcp login` |
| Your own skills | Kept in `.agents/skills` and mirrored via symlinks into `.claude/skills` |
| A note's source | Names the session as `claude:<id>`; reopen it with `claude --resume <id>` |
| Updates | Say "update GTM Brain" when it is offered, then run `/reload-plugins` or start a new session |
| Wording | Some skill instructions still say Codex |

## Antigravity (beta)

In Antigravity (`agy`), install from GitHub or a local checkout:

```bash
agy plugin install https://github.com/gtm-week/gtm-brain/tree/main/plugins/gtm-brain
# Or from a local checkout:
./scripts/dev-install.sh --agy
```

The native installer does not record the original URL. GTM Brain checks the documented GitHub source for updates unless you installed with `dev-install.sh --agy` or supplied `GTM_BRAIN_SOURCE` in Antigravity's environment.

If you previously added a standalone `gtm_brain` entry to `~/.gemini/config/mcp_config.json`, remove it (`agy mcp remove gtm_brain`) so the plugin's `mcp_config.json` is the only server.

Setup, saving, briefs, questions, linked projects and APPROVE work as in Codex. What differs:

| In Antigravity | |
| --- | --- |
| Dashboard | A link you open in your browser. Defaults to Antigravity in **Open with** (`antigravity://open?prompt=...`), or switch to Codex or Claude Desktop (Code) in the header |
| Schedules | Option A (Antigravity Desktop): Automations -> This computer (`Run in background`) on the local brain folder (CLI `/schedule` runs only in open CLI sessions). Option B (Linux, CLI-only, or closed app): OS `cron` or `launchd` running `scheduled-run.sh` or `daily-run.mjs` with `GTM_BRAIN_HOST=agy`, resolved `PATH` (`~/.local/bin` plus Node's bin dir), and a private log path (never `/tmp`), shown for confirmation before install |
| MCP tools | Call visible native tools directly. The plugin declares `query`, `ask_person`, `approve_change`, `compile_facts`, and `document` eager. For deferred tools such as `remember`, use `call_mcp_tool` and the schema from the active server |
| Your own skills | Kept in `.agents/skills` inside the brain |
| A note's source | Names the conversation as `agy:<id>`; reopen it with `agy --resume <id>` |
| Updates | Say "update GTM Brain" when it is offered, then start a new Antigravity session (troubleshooting: `agy plugin validate` and `agy plugin list --json`) |
| Wording | Some skill instructions still say Codex |

## 2. Create a brain (step 1: objects and setup)

```bash
mkdir ~/brain-try && cd ~/brain-try
codex
```

In a new Codex chat in the empty project, send `/gtmb-start`.
Setup reuses known answers and asks only for missing information. It creates Our company
(`company`), Strategy (`strategy`), Market (`market`), Target customers (`icp`), Our offer
(`offer`) and the creator's personal context. The dashboard and background summaries use
their defaults without extra questions. External companies are names linked to notes in
these contexts; they do not each get a context.

Check, in a terminal:

```bash
cat configuration/settings.yaml             # your answers; team with handles like maciej-konczal
cat memories/topics/company.md              # Our company: identity, team and internal work
ls memories/ memories/topics/               # one notes file per month, one cover per context
git log --oneline                           # one commit: setup
git config gtm-brain.lib                       # the pre-commit hook finds the lib through this
```

Without Codex, the same from a script:

```bash
bash $PLUGIN_ROOT/scripts/gtm-brain-setup/setup.sh --company Reflow --one-liner "returns automation for EU retailers" \
  --owner "Marta Nowak <marta@reflow.io>" --team "Tomek Zielinski <tomek@reflow.io>" \
  --tools "Attio (CRM), Gmail, Granola" --pipeline "Attio is our CRM; read deals live."
```

## 3. Changing the workplace info (step 1c: approve)

`configuration/settings.yaml` changes only through APPROVE. In Codex, in the brain folder:

1. Say: *"Change what we sell to also include UK retailers."*
   Expected: Codex writes `.gtm-brain/admin.proposed.md`, explains the change and calls
   `approve_change`, which shows a form with the change and an APPROVE choice. It does **not**
   edit the file and does not ask for APPROVE in the chat.
2. Choose APPROVE in the form.
   Expected: *applied and committed <hash>, approved by <your handle>*.
3. `git log -1` shows the commit; `tail ~/.gtm-brain/approvals.log` shows the audit line.
4. Type "APPROVE" or "ok" in the chat instead on another change: nothing is applied.
5. Change a line of a notes file (`memories/<YYYY-MM>.jsonl`) by hand, then start a new chat: the
   opening lines say the edit was put back, and the edited file is in
   `.gtm-brain/manual-edits/protected/`. The owner's own hand edit of the settings is kept and
   recorded; anyone else's waits as a proposal for the owner.

Without Codex:

```bash
sed 's/returns automation/returns automation, also UK/' configuration/settings.yaml > .gtm-brain/admin.proposed.md
node $PLUGIN_ROOT/scripts/gtm-brain-approve/approve.mjs . --diff
node $PLUGIN_ROOT/scripts/gtm-brain-approve/approve.mjs . --apply --by marta@reflow.io      # asks you to type APPROVE; --by: name, email or handle
```

## 4. Contexts and memories (step 2: contexts, load, remember)

In Codex:

1. New session in the brain folder. Ask *"what did the chat start tell you?"*
   Expected: the list of contexts with memory counts and whether each summary is up to date or behind, and "loaded last time".
2. *"load pipeline"*. Expected: the cover, the rule, and "Last 0 of 0 memories".
3. *"Remember that Pierre Aubert asked for a three-year TCO before the 12.09 steering meeting;
   source is the email from today."*
   Expected: *remembered m_xxxxxx in pipeline (Pipeline) · note · <your handle> · people: Pierre Aubert · "the note"*.
   `tail -1 memories/$(date -u +%Y-%m).jsonl` shows the JSON line, with `"context":"pipeline"`.
4. *"Remember that we decided not to discount for Bergstrom."* Expected: kind `decision`.
5. *"Forget memory m_xxxxxx, it was wrong."* Expected: a new record with `retracts`; `load
   pipeline` no longer shows the old one; the file still has both lines.
6. *"Create a context for the Berlin expansion; rule: everything about opening the Berlin
   office."* Expected: it confirms, then `memories/topics/berlin-expansion.md` exists.
7. `git add memories && git commit -m notes`: passes. Append a broken line to a month's notes
   file by hand and commit: rejected with the field-by-field reason. `git rm` a notes file and commit:
   refused too (append-only means the file cannot go).

Without Codex:

```bash
node $PLUGIN_ROOT/scripts/gtm-brain-contexts/contexts.mjs .
node $PLUGIN_ROOT/scripts/gtm-brain-load/load.mjs . pipeline
node $PLUGIN_ROOT/scripts/gtm-brain-remember/remember.mjs . --by marta@reflow.io --kind action --tools "gmail" \
  --people "Pierre Aubert" --content "Sent Pierre the TCO." --source gmail:19faefe8 --action "gmail:sent email:19faefe8"
node $PLUGIN_ROOT/scripts/gtm-brain-contexts/contexts.mjs . --new berlin-expansion "Berlin expansion" "Everything about the Berlin office."
```

## 5. Who is who (step 2b: names)

`entities/` holds one Markdown file per identity, in a folder per kind (`people/`,
`organizations/`, ...), including team members from setup.
Each file has a stable ID, name, aliases and contact references, plus a cited brief compiled
from context memories. New memories carry stable entity IDs alongside names.

In Codex:

1. *"Chris is Krzysztof Pawlak, email chris@reflow.io."*
   Expected: the identity tool creates his permanent Markdown file with the alias; `who_is` gives its path.
2. *"Remember that Chris asked Pierre for the deck."* (with `pipeline` loaded)
   Expected: the memory's `people` reads `["Krzysztof Pawlak", "Pierre Aubert"]`, and Codex
   tells you Pierre Aubert is a new person in entities/.
3. *"who is chris?"* Expected: Krzysztof Pawlak.
4. A one-word first name resolves when only one known person has it ("marta" → Marta Nowak);
   if two do, it stays as written and is reported.

Without Codex:

```bash
node $PLUGIN_ROOT/scripts/gtm-brain-entities/entities.mjs . --add "Krzysztof Pawlak" --alias "Chris, Pawlak" --email chris@reflow.io
node $PLUGIN_ROOT/scripts/gtm-brain-entities/entities.mjs . --who chris
node $PLUGIN_ROOT/scripts/gtm-brain-entities/entities.mjs .
```

Entity files are editable. Keep their expected frontmatter format; the reader reports the
file, field and a proposed repair if parsing fails, leaving the file unchanged. Handwritten
Markdown survives background refreshes. Use `add_name` for routine identity changes,
`remember` to update factual records, and `entity_facts` and `compile_entity` for cited briefs.

## 6. Compile (step 3)

A context's summary is **behind** when it has memories newer than its last compile. Compile rewrites the
cover from the memories. The script computes people, tools, related contexts, confidence and
the timestamps; Codex writes two pieces of prose: the summary and Working guidance under your
standing rule (which is never changed).

In Codex, after a few memories in `pipeline`:

1. *"compile"* (or *"compile pipeline"*).
   Expected: it lists what is behind, reads the facts, then reports one line per context:
   *compiled pipeline: 4 memories, people 2, tools 2, related marketing, confidence medium (N=4)*.
2. `cat memories/topics/pipeline.md`: frontmatter now has `summary`, `people`, `tools`,
   `related`, `last_active`, `confidence`, `compiled_at`, `compiled_by`; "When loaded" has your
   rule, then Working guidance. Not committed yet: say *"save"*, then `git log -1` shows it.
3. *"compile"* again: "every summary is up to date". Add a memory, compile again: only that context.
4. *"load pipeline"*: Codex reads the summary and any learned Working guidance.

Without Codex (you write the prose yourself):

```bash
node $PLUGIN_ROOT/scripts/gtm-brain-compile/compile.mjs . --stale
node $PLUGIN_ROOT/scripts/gtm-brain-compile/compile.mjs . --facts pipeline
node $PLUGIN_ROOT/scripts/gtm-brain-compile/compile.mjs . --apply pipeline --as-of <as_of from --facts> --by marta \
  --summary "Bergstrom Home is the active opportunity. Confirm its renewal owner. ..." --now ""
```

`related` is computed as "contexts that mention the same people". `confidence` is low under 3
memories, medium under 10, high above.

## 7. The dashboard (step 4: render)

`.gtm-brain/home/index.html` is a read-only view of the brain, rebuilt after each saved change.
The local server listens on `127.0.0.1`; `.gtm-brain/dash.json` holds its stable address.
The standalone live dashboard opens in the Codex pane and needs no login. Legacy `dashboard_browser`
values are ignored. Chrome setup is offered separately during onboarding for approved website
work that needs existing logins; MCP connectors remain the first choice.

- Browse contexts, memories, sources, entities, proposed changes and tool status.
- Questions about the brain contains questions tagged `brain-question`, identity ambiguities
  and proposed changes. Business follow-ups remain sourced context information.
- **Chat about this** opens a new Codex task in the absolute brain folder, with the current
  view and question references in a prepared prompt. Press Send to begin. It uses
  `codex://threads/new?path=<encoded-folder>&prompt=<encoded-prompt>`.
- The local page can save documents, edit entities and correct notes through guarded routes. Approvals, connections and settings go through the plugin. See [team write permissions](multiplayer/architecture.md#which-controls-write) for enrolled devices.
  The dashboard has no Add, Answer, Drop or approval controls and cannot start jobs.
- After an answer is saved with `retracts` pointing to its question, the viewer refreshes
  from the completed render, preserving view, search and scroll. It does not wait for a
  summary update. Revision events provide prompt updates; a one-second poll recovers misses.
- A lost connection shows the last update time. Opening the HTML file directly gives a
  saved copy with a working chat link, rather than a live view.

Onboarding choices use native Codex forms. If multi-select is unavailable, offer concrete
combinations in a single-select question. The progress card is view-only.

### Checking the dashboard in a browser (contributors)

The browser tests open the live dashboard of a generated brain in headless Chromium and check
what a person sees: the tabs and the health line, the base files with their state, entity
counts per kind, an entity page with its notes, notes newest first with a replaced note, the
workflows with their triggers and a run in progress, no edit or action anywhere, a saved note
reaching the open page, and no console errors. They use the e2e framework
(https://github.com/e2e-inc/e2e) with plain assertions only: no model, no API key. Node 22.22.3+
or 24.8+.

```bash
npm ci --prefix frontend/dashboard
npm run test:e2e:install --prefix frontend/dashboard   # once: the Chromium build the engine pins
npm run test:e2e --prefix frontend/dashboard           # about 15 seconds
```

`frontend/dashboard/e2e/serve.mjs` makes the brain (`test/e2e/generate-brain.mjs`, small shape,
plus an adopted document, a scheduled workflow and a run in progress) in a scratch folder under
the system temp directory with its own `CODEX_HOME`, renders it and runs `server/dash.mjs` on a
free port. The runner starts it and stops it when the run ends, passed or failed, and the scratch
folder goes with it; no server or browser is left running. A run that was killed outright cannot
clean up: the next run stops the server it left and removes its folder. A failed test leaves its trace,
screen and screenshot in `frontend/dashboard/.e2e/results/` (gitignored). Rebuild the dashboard
(`npm run build --prefix frontend/dashboard`) before running them after a change under
`frontend/dashboard/src`. They are not part of `node --test`; CI runs them in their own job,
which does not block a merge.

## 8. Recall (step 5)

Search across every context, loaded or not. Uses Node's built-in SQLite full-text index,
kept in `.gtm-brain/memory-index.sqlite` and updated when source files change; nothing to install, nothing committed.
The disk-backed cache also serves exact memory queries. It is rebuildable from the brain files,
uses a small page cache, and reads source records incrementally. Keyword indexing requires
`node:sqlite` with FTS5: Node 22.16+ or 24+ (22.13-22.15 and 23 lack it).

In Codex:

1. *"what do we know about the TCO?"* Expected: the matching memories grouped by context,
   each marked loaded or not loaded, with dates and authors.
2. *"what do we know about the CFO?"* Expected: the same hits, because "the CFO" is an alias of
   Pierre Aubert in `entities/` (it says: expanded: Pierre, Aubert).
3. *"did we ever talk about unicorns?"* Expected: "nothing recorded about that", not a guess.
4. *"tell me about Pierre Aubert"* Expected: a three-line summary and a link to
   `entities/people/pierre-aubert-<short id>.md`: identity, a current cited overview, per-context state,
   open threads, relationships, recent developments and source pointers. A stale brief shows
   dated evidence until refreshed. No person page is created under `.gtm-brain/`.

Without Codex:

```bash
node $PLUGIN_ROOT/scripts/gtm-brain-recall/recall.mjs . "TCO"
node $PLUGIN_ROOT/scripts/gtm-brain-recall/recall.mjs . --person "Pierre Aubert"
```

## 9. Saving (git in the app)

Everything Codex writes is kept at once: one commit per change, in your name, shared when the
brain has a remote. You never say save. `save` exists for edits made by hand outside Codex (a
cover changed in an editor, names fixed by hand). APPROVE commits the workplace info; the
scheduled run's compile commits its covers; setup makes the first commit; upgrade keeps the rules
it refreshed. Anything you had staged yourself stays out of these commits.

Every writer ends with *kept*, or *kept, not shared yet* when the brain has a remote: the push runs
in the background and the next chat start says so if it failed. There is nothing for you to do; the badge on
the chat start keeps files changed outside Codex; ask Codex to save if needed. From a terminal the scripts commit by themselves, one commit per change (`git log`
reads as a diary). `approve` commits in the app too, after you choose APPROVE in its form.

A clone on another machine needs the plugin installed: the pre-commit hook validates memories
through the plugin's lib and refuses to commit them without it. The chat start points the
clone's git config at the running plugin, so opening the folder in Codex once is enough.

## 10. Fork (step 6)

One thread inside a context deserves its own context: a big deal in `pipeline`, one market in
`marketing`. Fork copies the standing rule, including purpose and boundaries, copies the matching memories (tagged
`forked:<from>`), and loads the new context. The original keeps everything.

In Codex: *"Bergstrom is becoming its own thing; fork it out of pipeline."* Expected: it
confirms the name and filter, then *forked pipeline -> bergstrom: 2 of 5 memories copied*.
Codex should also offer this itself when many memories in one context are about one account.

```bash
node $PLUGIN_ROOT/scripts/gtm-brain-contexts/contexts.mjs . --fork pipeline bergstrom "Bergstrom Home" --filter bergstrom
```

## 11. The scheduled run (step 7)

Compile every context whose summary is behind, render, save the covers, on a schedule. Two ways:

**A. Desktop app, Scheduled tasks.** In the local brain folder, create a scheduled task with this text:

> Run the gtmb-sync skill as the scheduled run: compile every context whose summary is behind with by: schedule, render the
> dashboard.
> Do nothing else.

Weekly (Sunday 20:00) or nightly. Run it in the local folder (Codex: Scheduled tasks -> "run in the local project"; Claude Desktop: Scheduled -> New scheduled task on the local brain folder with Automatically approve; CLI `/loop` and `CronCreate` are in-session only and Claude cloud scheduled tasks run on fresh clones without local brain files; Antigravity Desktop: Automations -> This computer with Run in background; CLI `/schedule` runs only in open CLI sessions). Computer on, app running.

**B. launchd or cron** (Linux, CLI-only, or closed app - no app needed):

```bash
bash $PLUGIN_ROOT/scripts/gtm-brain-schedule/scheduled-run.sh ~/brain-try      # run it once by hand first
```

Then copy `scripts/gtm-brain-schedule/launchd.plist.example` (replace `<PLUGIN_ROOT>` and `/Users/YOU` with the brain folder, resolved `PATH`, and user-private log path under `~/Library/Logs/`, and uncomment `GTM_BRAIN_HOST=claude` for Claude Code or `GTM_BRAIN_HOST=agy` for Antigravity; load with `launchctl`), or confirm a `cron` line with resolved `PATH` (`~/.local/bin` plus Node's bin dir) and a private log path under `.gtm-brain/` (never `/tmp/gtm-brain-compile.log`). Both call `codex exec` (Codex), `claude -p` (Claude Code, `GTM_BRAIN_HOST=claude`), or `agy -p ""` (Antigravity, `GTM_BRAIN_HOST=agy`), so the active CLI must be signed in.

Check: `git log --oneline | head` shows `scheduled: compile pipeline`; `.gtm-brain/hooks.log` has
`scheduled-run` lines; the dashboard's "Needs attention" is empty.

## 12. Connecting the tools (connect)

Setup records which tools you use; `connect` checks Codex can reach them. The tools that
matter (HubSpot, Attio, Gmail, Google Calendar, Granola, Wispr Flow, Linear, Notion, ...) have
an **official Codex plugin** in the curated marketplace (`openai-curated-remote`). The check
matches each tool name against the live catalog, by plugin id or display name, so a plugin that
appears next week is found without a plugin update; nothing is listed in the plugin itself.
Installing one is one command; you sign in once in the app.

The check runs by itself at every chat start (about a second) and feeds the dashboard's Tools
panel; Codex then offers, unasked, to install a listed tool that is missing or to add an installed
plugin that the settings do not mention. On demand: *"connect my tools"*. Expected, per tool:
*installed* / *available, not installed*
(with the command) / *no official plugin* (export or paste). Say yes to install HubSpot or
Attio; Codex runs `codex plugin add hubspot@openai-curated-remote` and tells you to sign in
when prompted. Then *"is HubSpot connected?"*: Codex reads one deal and records
`read test: ok (57 deals)`. The session line shows `tools: hubspot ● gmail ○ granola ✕`.

Without Codex:

```bash
node $PLUGIN_ROOT/scripts/gtm-brain-connect/connect.mjs . --check
codex plugin add attio@openai-curated-remote
```

Credentials are personal (`.gtm-brain/tools.json` is local and ignored). A teammate runs `connect`
in their own Codex. **This is the part to test first with a real HubSpot or Attio account:**
whether the sign-in is really one click, and what the read test returns.

## What is where

```
plugins/gtm-brain/
  lib/brain.mjs              the file format: read, validate, append. Everything goes through it.
  skills/<workflow>/SKILL.md user workflow; references/ holds internal procedures
  skills/gtm-brain-*/           operation scripts keep their existing paths
  session/                   the chat start the MCP server runs (lists contexts, puts back protected-file edits)
  templates/                 AGENTS.md, the settings, rules and schema, pre-commit hook, gitignore
```

A brain, after setup:

```
configuration/settings.yaml             workplace info, changed via APPROVE
configuration/rules.md, schema.md       the brain's rules and what it keeps per kind
configuration/about-us/*.md             the base documents
entities/<kind>/*.md                    identity metadata and cited briefs from context memories
memories/<YYYY-MM>.jsonl                append-only records, a file per month; the fields are validated in lib/brain.mjs
memories/topics/<slug>.md               the context cover
workflows/*.md                          the workflows
.gtm-brain/                             ignored: loaded-contexts.json, hooks.log (activity), drafts for APPROVE
```

## When something is off

- Codex offers a skill that does not exist (`init`): the app cached an old skill list. Start a
  new chat, then quit and reopen the app. If it persists: `codex plugin add gtm-brain@gtm-brain` again.
- No opening lines in a chat: the chat start runs on the chat's first GTM Brain call, so a chat
  that never calls a GTM Brain tool gets none. Ask for the brain's status to trigger it.
- A local install (`./scripts/dev-install.sh`) works in chats but GTM Brain is missing from the app's Plugins
  tab: the tab lists a local marketplace only when its folder is a trusted project. Open the
  checkout as a project in Codex and accept the trust prompt. `codex plugin list` shows the truth
  either way.
- A local install goes back to an older version every time the app starts: a second checkout
  that Codex trusts still has `.agents/plugins/marketplace.json` with the marketplace name
  `gtm-brain`, and the app reinstalls from it at launch whatever `config.toml` says. Rename or remove
  that manifest in the other checkout, then run `./scripts/dev-install.sh` again.
- `codex exec` hangs: add `</dev/null`.
- Pre-commit says the plugin is not installed: `git config gtm-brain.lib <path to plugins/gtm-brain/lib/brain.mjs>`,
  or open the folder in Codex once (the chat start sets it).
- Pre-commit says a record "was changed" or "removed": memories are append-only. Restore the
  file (`git checkout memories/<YYYY-MM>.jsonl`) and record the correction with
  `remember --supersedes` or `--retracts`.
- Setup says the folder is not empty: it makes its own repo, hooks path and git identity there;
  give it an empty folder (a README and a `.gitignore` may stay; the ignore rules are merged).

The dashboard server listens on 127.0.0.1 only and accepts reads. It serves rendered files
and revision notifications, rejects other host names and refuses all write requests.
Chat about this is a navigation link; changes and approvals happen in Codex.

## What the guards do and do not do

The protected-file guard and the pre-commit hook stop the model, and you, from changing the
protected files by mistake: a direct edit is put back at the next chat start or save (the edit
is kept in `.gtm-brain/manual-edits/protected/`), a changed or removed memory is refused at commit,
admin changes need the person's APPROVE in the `approve_change` form or typed in a terminal. The GTM Brain
tools run outside the sandbox and commit only through `save`, on your word. They do not
stop a determined person with the terminal: `git commit --no-verify`, a rewritten history, or
Codex run with full access and no sandbox all get past them. The audit is the git history on the
shared remote; the guards keep it honest, they do not make it tamper-proof.

## Also

`GUIDE.md` is the ten-minute guide for the person using it; `COMMANDS.md` the reference for every
command.
