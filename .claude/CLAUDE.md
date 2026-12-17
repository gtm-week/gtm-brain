# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The contributor invariants live in AGENTS.md and apply here in full: @../AGENTS.md

AGENTS.md is written for Codex, the host GTM Brain runs in. Its "Default onboarding interaction" and
"Computer Use" sections are generated blocks describing how the plugin behaves inside a company
brain (Codex's question box does not exist in a Claude Code session). When working on this repo from Claude Code, the section that binds you is
"Contributor invariants". Do not hand-edit the generated blocks; see "Derived text" below.

## What this repo is

The source of `gtm-brain`, a Codex plugin that keeps a revenue team's "company brain" in the team's
own git repo. This repo is the plugin, never a brain: test brains live in a scratch folder outside
the checkout (`/brain/` and `/work/` are gitignored as a safety net).

## Commands

Node 22.16+ or 24+ (the memory index uses `node:sqlite` with FTS5), git. Runtime code has no npm dependencies, so
there is no install step and no linter.

```bash
node --test 'plugins/gtm-brain/test/*.test.mjs'            # whole suite (quote the glob in zsh)
node --test plugins/gtm-brain/test/brain.test.mjs          # one file
node --test --test-name-pattern='<regex>' plugins/gtm-brain/test/brain.test.mjs   # one test

node plugins/gtm-brain/test/live/harness-bench.mjs         # live Codex A/B: bare / plugin / brain on 3 tasks (~4 min)
node plugins/gtm-brain/test/live/tool-routing.mjs skills   # live Codex through the skill cases on a seeded brain; one case: skill-todo
node plugins/gtm-brain/test/live/tool-routing.mjs skills --agent claude   # same cases on Claude Code (--dry-run prints the command plan)
node plugins/gtm-brain/test/live/claude-smoke.mjs          # live Claude Code: setup, the protected-file guard, go ahead vs APPROVE (~2 min)
node plugins/gtm-brain/test/live/scenarios.mjs             # live Codex: ten saving sentences on a clean brain, pass or fail each (~5 min)
node plugins/gtm-brain/test/live/mentor-bench.mjs          # live Codex through the mentor skills on a made-up brain, a claude-fable-5-2 judge scores each 1 to 5; --cases icp, --dry-run; results in ~/gtm-brain-bench/mentor (~25 min)
node plugins/gtm-brain/test/live/versus-bench.mjs          # live Codex: GTM Brain vs one Markdown file vs keyword-vector store vs Codex memory on 27 judged questions; --arms a,b --questions recall-1, --judge-only <run>; results in ~/gtm-brain-bench/versus (builds ~1 h once, then ~2 h)

node scripts/sync-derived.mjs                           # regenerate derived blocks and schema
node scripts/sync-derived.mjs --check                   # report drift only (the suite runs this)

npm ci --prefix frontend/dashboard                      # dashboard frontend, only when touching it
npm run build --prefix frontend/dashboard               # writes plugins/gtm-brain/scripts/gtm-brain-render/ui/

./scripts/dev-install.sh                                # install this checkout into Codex, then start a new chat
./scripts/dev-reset.sh [brain-folder]                   # wipe the test brain (default ~/Desktop/test-brain) and reinstall
```

Run the suite before every commit that touches `lib/`, a skill script, a server or a session script. Tests
build throwaway brains with `setup` and set `GTM_BRAIN_NO_COMMIT` where committing must stay off.
`plugins/gtm-brain/test/live/` holds benchmarks and fixtures that talk to real connectors; they are
not `*.test.mjs` files and are not part of the suite.

`scripts/hooks/pre-push` (enabled by `./scripts/dev-install.sh`) runs the suite before a push to `main`, then
the harness bench when the push changes anything under `plugins/gtm-brain/` but `test/`. The bench
fails when the plugin makes Codex solve fewer tasks than without it, adds more prompt tokens than
`GTM_BRAIN_BENCH_MAX_OVERHEAD`, or calls GTM Brain tools for a self-contained puzzle.
`GTM_BRAIN_SKIP_BENCH=1 git push` skips it. Then, when `claude` is on PATH, the Claude Code smoke runs the
same checkout through four `claude -p` turns; `GTM_BRAIN_SKIP_CLAUDE=1` skips it.

`scripts/dev-reset.sh` only wipes a folder that is empty or that it created itself (tracked in the
gitignored `.dev-brains`); it never deletes a real brain.

## Architecture

Everything that ships is under `plugins/gtm-brain/`. The layers, from the outside in:

- **Skills** (`skills/gtmb-*/SKILL.md`): the thirty-four user-facing workflows. Detailed procedures
  live in each skill's `references/`. These are what people install, so developer workflows never
  go here.
- **MCP server** (`server/server.mjs`): hand-rolled stdio JSON-RPC, Node built-ins only. Each tool
  is a thin wrapper that spawns an operation script with the brain folder as cwd and returns its
  text. `run()` resolves a script under `scripts/` first, then `skills/`, which is why old script
  paths stay valid. Some tools are filtered out of `tools/list` but still answer `tools/call`:
  the compile tools (only when
  `GTM_BRAIN_RUN` is set, i.e. scheduled and background runs) and the retired reads that `query`
  now covers.
- **Operation scripts** (`scripts/gtm-brain-*/`): one folder per operation (remember, load, compile,
  render, setup, approve, upgrade, ...). No `SKILL.md`; they are run by the server, the session scripts and
  the skills.
- **lib** (`lib/brain.mjs` plus focused modules): the file format and the only write path. Records,
  context covers, entity names, the loaded set, `commit`, `save`, `rerender`. The two deliberate
  exceptions that write the settings file outside the lib are `setup` and `approve`.
- **Chat start** (`session/`): the plugin declares no hooks (since Codex 0.164 any plugin change
  switches hooks off until the person reviews them). On a chat's first GTM Brain call the server
  runs `session/session-start.sh`, which refreshes the brain, and returns the opening lines before
  that call's result. `lib.guardProtected` (at each chat start and before every save) puts back a
  direct edit of a protected file (a notes file, the company's interactions file, and `brain/admin.md` in
  a brain of layout 1 or 2) and keeps the edit in `.gtm-brain/manual-edits/protected/` (`work/` before layout 4).
- **Dashboard**: `scripts/gtm-brain-render/render.mjs` builds `.gtm-brain/home/index.html` (`work/home/` before layout 4) from the brain
  files; `server/dash.mjs` serves it on 127.0.0.1 with revision events; the standalone editors save documents, entities and notes.
  On enrolled devices, `POST /desk-action` also handles private reviews and permitted company actions. The React
  Overview is built from `frontend/dashboard/` into `scripts/gtm-brain-render/ui/` and committed, so
  users never run npm. The legacy HTML client remains as the fallback and hosts the evidence views.

### Two ontologies, two kinds of tools

`ontology/gtm-brain.ossie.json` describes the plugin's own interactions. At startup the ontology
layer (`lib/ontology/`, ported from Allethic) turns it into first-class MCP tools (`remember`, `query`,
`describe_object`, `list_objects`, ...) backed by `server/files-backend.mjs`. `server.mjs` then
extends the generated `query` with derived views (status, brief, customers, meetings, health, ...)
and a read-only SQL mode over the memory index.

A company's own interactions live in its `configuration/interactions.json` (`brain/ontology.ossie.json`
before layout 4, the same Ossie file). The server does not know the
brain at startup, so these can never be registered as tools: they are listed per call and run
through the single fixed tool `interact`. New ones go through `propose_interaction` and the APPROVE
form of `approve_change`.

`lib/ontology/` is GTM Brain code: it loads Ossie files with the `ALLETHIC` extension block and
generates the tools. Keep the `ALLETHIC` block name; every company's interactions file
carries it.

### The memory index

`lib/memory-index*.mjs` and `server/memory-reader.mjs` / `memory-worker.mjs` maintain a disposable
SQLite search cache in the brain's `.gtm-brain/` (`work/` before layout 4). The JSONL files and entity Markdown are the truth; the
index can always be rebuilt from them and is never a second store.

### A brain on disk

Layout 4, what setup makes (`lib/brain-paths.mjs` answers every path by the brain's layout; the move is
`lib/layout-four.mjs`):

```
configuration/about-us/                the base documents and their files
configuration/rules.md, schema.md      the rules and the schema
configuration/settings.yaml            workplace info, the owner's to change
configuration/interactions.json        the company's own interactions, protected
entities/<kind folder>/<name>-<id>.md  identity, aliases, cited brief; hand-editable
memories/<YYYY-MM>.jsonl               append-only records, one file per month of `at`
memories/topics/<slug>.md              the compiled cover of a context (a topic)
workflows/, layout.json, README.md, AGENTS.md, CLAUDE.md
.gtm-brain/                            gitignored: dashboard, loaded set, tools.json, hooks.log, index
```

Layouts 1 to 3, still read and written for a brain that has not moved:

```
brain/admin.md                         workplace info, protected, changed only via APPROVE
brain/entities/*.md                    identity, aliases, cited brief; hand-editable
brain/contexts/<slug>/context.md       the compiled cover
brain/contexts/<slug>/memories.jsonl   append-only records
README.md                              what goes where, written by setup
<slug>.md, <folder>/<slug>.md          documents (kind: document), files in a folder of the same name
brain/ontology.ossie.json              the company's own interactions, protected
work/                                  gitignored: dashboard, loaded set, tools.json, hooks.log, index
```

## Derived text

`plugins/gtm-brain/policies/questions.md` and `computer-use.md` are the sources for the marked blocks
(`<!-- generated: <name>; edit plugins/gtm-brain/policies/<name>.md -->`) in `AGENTS.md`, `INSTALL.md`,
`plugins/gtm-brain/templates/AGENTS.md` and `skills/gtmb-start/references/questions.md`. The batch
memory schema in the ontology is derived from `remember.input_schema.properties` the same way.
`policies/core.md` (the core rules) fills only the template's first section, and `server/server.mjs`
reads it into the MCP instructions.
Edit the source, run `node scripts/sync-derived.mjs`, commit source and output together.
`templates/legacy/` snapshots are immutable fixtures and are excluded. The Claude Code declarations
(`plugins/gtm-brain/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`) are derived from
`.codex-plugin/plugin.json` the same way; never edit them by hand.

## Shipping a change

Anything under `plugins/gtm-brain/` that users should receive needs a version bump in
`.codex-plugin/plugin.json`, and the same number in the cache paths in `docs/SETUP.md` and
`docs/COMMANDS.md` (a test holds them together), then `node scripts/sync-derived.mjs`: the Claude Code
manifest and marketplace are generated from the Codex one and carry the version. Changing `templates/AGENTS.md` first requires a
snapshot of the outgoing file in `templates/legacy/AGENTS-<old version>.md` plus a
`templates/legacy/manifest.json` entry. Re-run `./scripts/dev-install.sh` to try the change in Codex.

## Docs map

Describe a feature once, in its owning document, and link from the others: `README.md` (short:
what it is, install, start, set up, every day, dashboard, update; at most 160 lines, at most about twelve commands), `INSTALL.md`
(standalone instructions for the installing agent), `docs/HOW-IT-WORKS.md` (the four parts, the architecture, what is on disk),
`docs/SKILLS.md` (every shipped skill), `docs/ONBOARDING.md` (first-use walkthrough),
`docs/GUIDE.md` (everyday use), `plugins/gtm-brain/MANUAL.md` (how a brain works and how to change it; ships with the plugin, Codex answers "how does the brain work?" from it), `docs/COMMANDS.md` (every tool and command and the files it writes),
`docs/SETUP.md` (manual install and contributor verification), `docs/releases/RELEASE-0.35.md` (what 0.35 changes and its known limits; the update steps live in MANUAL.md), `docs/DOCUMENTS.md` (documents
feature), `docs/USER-SKILLS.md`, `docs/skill-template/README.md` (contributing a shipped skill), `IMPORT.md` (its text is duplicated word for word as the body of
`plugins/gtm-brain/claude/gtm-brain-export/SKILL.md`; keep the two in step). Only `README.md`, `INSTALL.md`,
`IMPORT.md` and `AGENTS.md` stay in the top folder (this file lives in `.claude/`, where Claude Code also reads it, and `CONTRIBUTING.md` in `.github/`, where GitHub links it); every other document goes in
`docs/`, with a line in the index `docs/README.md`.
