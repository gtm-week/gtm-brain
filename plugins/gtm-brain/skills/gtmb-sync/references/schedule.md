# GTM Brain: Schedule refresh and summary updates

Keep authored brain content in English. Preserve names, source quotes and the exact approval token `APPROVE`.


> For humans: the "dreaming" job. Once a night or once a week, the scheduled run compiles every context that
> has new notes, rebuilds the dashboard, and saves. Monday morning the summaries are current.

## Daily source sync (recommended)

Follow [source sync setup](source-sync.md) during onboarding or when scheduling sync.
Create or update the accepted automation through the host tools, then verify it. The source
sync job follows gtmb-sync first, then the compilation steps below. This fetches new company
evidence; compilation-only jobs summarize what is already saved.

## If you are the scheduled run

If this task requests source sync, first follow gtmb-sync in unattended mode with the
confirmed person and approved sources in the task. Continue compilation after source failures.
Do not run meeting capture a second time after sync has already handled it.

Otherwise, if this task explicitly requests daily refresh and a submitted meeting policy exists, first
follow [meeting capture](../../gtmb-use-brain/references/meetings.md) for the confirmed person.
Capture new/updated source evidence, refresh selected calendar references, and record coverage
per source. No questions. Continue with the steps below even when a connector fails. A task
that only asks for compilation remains compilation-only.

First call `capture_chats` with `mode: run` once: the nightly chat capture reads this brain's chats changed since its last pass and saves the outcomes nobody saved (it runs in the background and records its own result; never wait for it).

For compilation, do exactly this:

1. Call the GTM Brain tool `compile_facts` with no `context`. For each context that is behind,
   read and follow the [compilation procedure](../../gtmb-use-brain/references/compile.md) with `by: schedule` (facts, then `compile_apply` with the `as_of`
   it returned). No questions; if the facts are thin, write a short summary rather than none.
2. Call `query` (memories by entity) without an entity. For every stale brief, follow the
   [entity compilation procedure](../../gtmb-use-brain/references/entity-compile.md), with the same by.
   Include entity briefs even when no context cover is behind.
3. Call `render_dashboard`. Each compilation kept its result already; there is nothing to save.
4. The compilation phase never remembers facts, edits identity metadata or workplace info, or creates contexts. Source capture happens only in the explicitly requested sync phase.

## When setting up a schedule with a person

Read [onboarding questions](../../gtmb-start/references/questions.md) once.
Use structured choices for cadence and timing only when they are still missing; include
exact times and the person's timezone. Keep async question turns alive while waiting.
A scheduled run never asks these questions; this applies only to interactive setup.

## Compilation-only maintenance in the desktop app (Option A)

For a submitted summaries-only choice, configure this prompt through the host automation
tool in the local brain folder:

```
Run the gtmb-sync skill as the scheduled run: compile every context and entity brief whose summary is behind with by: schedule, render the dashboard. Do nothing else.
```

Timing: weekly, Sunday 20:00, or nightly at 06:00. Run it **in the local project** (not a
background worktree), so it writes the real brain.

- **Codex app**: open the brain project, **Scheduled tasks**, new task, "run in the local project".
- **Claude Desktop**: open **Scheduled**, choose **New scheduled task** on the local brain folder with **Automatically approve**. Note: Claude Code CLI `/loop` and `CronCreate` are in-session only (they stop when the session exits), and Claude cloud scheduled tasks run on fresh clones without local brain files.
- **Antigravity**: open **Automations -> This computer** (`Run in background`) on the local brain folder. Note: CLI `/schedule` runs only inside an open CLI session and stops when that session exits.

The computer must be on and the app running at that time; if it was not, the task runs when the
app is next open, and the next chat start kicks the background run for anything still waiting.

## Option B: a system scheduler (Linux, CLI-only, or closed app)

[scheduled-run.sh](../../../scripts/gtm-brain-schedule/scheduled-run.sh) runs the same compilation through the active host CLI (`codex exec` on Codex, `claude -p --permission-mode dontAsk` on Claude Code when `GTM_BRAIN_HOST=claude`, or `agy -p "" --sandbox --disable-slash-commands --mode auto --input-format stream-json --output-format stream-json` on Antigravity when `GTM_BRAIN_HOST=agy`):

```
bash "${PLUGIN_ROOT}/scripts/gtm-brain-schedule/scheduled-run.sh" /path/to/brain
```

Show the exact entry below with the resolved `PATH` (`~/.local/bin` plus your Node binary directory) and a user-private log path (`$HOME/Library/Logs/gtm-brain-compile.log` or the brain's `.gtm-brain/compile.log` - never `/tmp/gtm-brain-compile.log`). Install or edit `crontab` / `LaunchAgents` only after explicit user confirmation (`questions.md`).

- **macOS `launchd`** (nightly at 02:00 or weekly Sunday 20:00): copy [launchd.plist.example](../../../scripts/gtm-brain-schedule/launchd.plist.example) to
  `~/Library/LaunchAgents/io.gtm-brain.compile.plist`, replace `<PLUGIN_ROOT>` and `/Users/YOU` (brain folder, `PATH`, and user-private log path), uncomment `GTM_BRAIN_HOST=claude` for Claude Code (or set `GTM_BRAIN_HOST=agy` for Antigravity), then run
  `launchctl load ~/Library/LaunchAgents/io.gtm-brain.compile.plist`.
- **Linux or macOS `cron`**: a line such as:
  `0 20 * * 0 PATH="$HOME/.local/bin:<node-bin-dir>:/usr/local/bin:/usr/bin:/bin" GTM_BRAIN_HOST=claude /bin/bash <plugin>/scripts/gtm-brain-schedule/scheduled-run.sh /path/to/brain >> /path/to/brain/.gtm-brain/compile.log 2>&1` (use `GTM_BRAIN_HOST=claude` for Claude Code, `GTM_BRAIN_HOST=agy` for Antigravity, or omit `GTM_BRAIN_HOST` on Codex).

## Checking it ran

`git log --oneline | head` shows `scheduled: compile ...`; `work/hooks.log` (or `.gtm-brain/hooks.log`) has a
`scheduled-run` line; the dashboard's "Needs attention" is empty.

## Daily refresh and compilation in one job

After the person submits capture scopes and a daily timing, use this scheduled-task prompt:

```
Run GTM Brain daily maintenance for <confirmed handle>. Read meeting_overview and follow the
submitted meeting_policy and the use-brain meetings reference. Capture new/updated meeting
evidence, resume processing records, and refresh selected calendar references. Record
meeting_coverage separately per source after checking writes. Calendar failure does not block
capture or compilation. Then follow gtmb-sync's compilation steps and render. No questions.
```

For an existing system scheduler (or after explicit confirmation), the equivalent entry point is:

```sh
node <plugin>/scripts/gtm-brain-schedule/daily-run.mjs /path/to/brain <confirmed-handle>
```

The runner uses that host's existing connector access (Codex, Claude Code with `GTM_BRAIN_HOST=claude`, or Antigravity with `GTM_BRAIN_HOST=agy`) and native permission settings so connected user connectors stay available.
It does not install a scheduler or connect accounts. Without a submitted policy it only
compiles saved evidence. Keep the existing scheduled-run.sh for compilation-only jobs.
