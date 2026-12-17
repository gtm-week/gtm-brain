# Did anyone reach Nolan, and who’s calling him back?

Open Casey’s day, report a conversation and check what Jo sees. Three introductions went out. Casey owns the call and Jo owns the deal. The conversation can close the contact request. It leaves feedback and CRM verification open.

## Start from a clean checkout

Both companies and all evidence are fictional. The business clock starts on 14 December 2026 at 08:00 UTC, or 09:00 in Vienna and 03:00 in New York.

Use a **trusted, disposable local account** on Linux or macOS with Git, Bash, Node 24, npm, PostgreSQL 18 tools (`initdb`, `pg_ctl`, `psql`), OpenSSL 3 and Google Chrome. Put the tools on your PATH. For Chromium, set `GTMB_CHROMIUM` to its executable path. The browser needs a graphical desktop for interactive use.

Reserve loopback ports 47528 for the app, 47529 for browser TLS and 56528 for PostgreSQL. PostgreSQL uses trust authentication. Anyone with local access could impersonate a database role. Keep the ports private. Run as a regular user.

From the repository root, run one command.

```sh
npm run demo --prefix apps/multiplayer
```

The launcher installs missing dependencies from the lockfile, prepares a local cluster, builds the app if needed and starts the service and worker in the background. The first install needs npm registry access. No paid service, Codex account, model, customer workspace or provider key is needed.

Wait for **Ready**. Run the remaining commands in `apps/multiplayer`. Open the rep’s browser from one terminal. Use another terminal for Jo. The browser window has its own temporary profile. A cookie signs Casey in, so copying the address to another browser won’t sign you in.

```sh
cd apps/multiplayer
npm run demo -- --open=fern
```

## Five-minute exercise

1. On **Operating Day**, find **Call Nolan about the introductions**. Open **Three introductions sent**. Check which recipients the source names and what it leaves unknown. Go back. Use **Snooze 1h** on the Orchard hiring signal. Nolan’s call stays visible.
2. On the call, choose **Log outcome**. Keep **Attempted** and **Europe/Vienna**. Set **Call occurred** to 14 December 2026 at 08:36. Enter “No answer. Left no message.” Save. The call stays open.
3. Log another outcome. Choose **Reached · callback**. Set the call to 14 December at 08:52 and **Callback due** to Friday 18 December at 10:00 in Vienna. Enter “Reached Nolan. He was presenting and requested a call Friday at 10. Feedback is still open.” Save. Pick 18 December. Expect one callback for Casey at 10:00, or 09:00 UTC.
4. As Jo, run the two commands below from a second terminal. The first asks “What happened with Nolan and what remains open?” in the company folder and the linked Launch project, then reads the Northwind and Nolan briefs. The second prints dashboard links for both folders. Open the company link. Check Casey’s words, time, owner and source against his report. Look for the open feedback and CRM items. Jo’s view should still show the hiring signal.
5. For a deliberate failure, open **Campaigns**. Choose **HeyReach** and **Harbor · Product lab**. Open **72 entries**, filter to **failed**, and inspect the run for entry 54. Read the Clay source row, go back and open the definition. Version 3 requires a verified domain. Go back twice. Expect the same 9 failed entries with entry 54 in focus.

```sh
cd apps/multiplayer
npm run demo -- --query=fern
npm run demo -- --dashboard=fern
```

The commands start the repository’s GTM Brain MCP server and call its ordinary tools. Each command ends its server process. The dashboard stays up. The [optional Codex host check](../../apps/multiplayer/README.md#check-codex) needs a separate profile and the Codex CLI. A real model conversation, another machine and an uncoached reviewer’s completion time remain separate checks.

## Compare the two companies

Close Casey’s window before switching. Both teams have people called Jo Chen, Casey Reed and Nolan Moss. The user IDs, sessions, folders, company records and policies are separate.

| Team | Rule for a fresh, verified community signup | What to check |
| --- | --- | --- |
| Fern & Co | `fit_score` at least 80, observed within 168 hours | Nolan’s 85 reuses Casey’s open call. The Harbor table has 53 completed, 9 failed, eight excluded and two stopped. Duplicate completion yields one review and zero enrollments. |
| East Works | `segment` equals `priority`, observed within 168 hours | Nolan qualifies by category. Fern’s report is absent. Log the call at 02:52 on 14 December in New York. A callback at 11:00 on Tuesday 22 December falls at 16:00 UTC. |

```sh
npm run demo -- --open=east
```

In another terminal, use `npm run demo -- --query=east` and `npm run demo -- --dashboard=east`. For a second buyer, follow [Nina’s request through proposal review](meeting.md) at Fern.

## Change the rule

Jo can use the plugin’s workflow tool from the linked Fern profile. These commands exercise it directly. Start on the original demo clock. Run the preview and review its results before publishing.

```sh
npm run rule -- status
npm run rule -- preview 90
```

Replace `PREVIEW_ID` with the ID the preview printed. Publish only that tested revision. Then send a new [Fieldnote signup](../../apps/multiplayer/demo/fieldnote.json).

```sh
npm run rule -- publish PREVIEW_ID
npm run demo -- --signup=demo/fieldnote.json
npm run rule -- status
npm run rule -- pause
```

Expect `outsideCriteria` for the new score of 85. Follow the run in **Shared workflows**. The first publication still explains Nolan’s assignment. Pausing keeps accepted work and prevents new automatic dispatches. Use `npm run rule -- resume` to resume.

Repeat the exact Fieldnote command to see a duplicate receipt and the same run ID. For a new case, copy the JSON file, change both `eventId` and `submissionId`, use a later `observedAt` before the current clock and try `fit_score` 95. Pass the copy’s path to `--signup`. With the routine running, expect `qualified`. Reusing an event ID with changed content should fail.

## What setup supplies

- [Fictional history](../../apps/multiplayer/lib/seed.ts) includes a historical signup, the open contact, two separate obligations, three sent introductions and read-only CRM observations. Phone and recipient replies are unavailable. Casey’s existing assignment predates the new signup.
- [Provisioning](../../apps/multiplayer/test/native-fixture.mjs) creates memberships and 24-hour test sessions, previews and publishes version 1 for each company and checks delivery of [Nolan’s signup](../../apps/multiplayer/demo/nolan.json). The sample rule has read access to CRM, submissions, enrichment and campaigns. East substitutes its category. One invalid signature fails, then two signed deliveries yield one run per company. The engineer’s plugin stays stopped during delivery.
- [Scratch folders](../../apps/multiplayer/test/native-client.mjs) link Northwind Studio and Nolan Moss to the Launch project. Only Jo’s temporary home has its device binding and private review ledger. Keep `.data`, `.env.local` and those homes private. Use the printed commands to select the matching profile.
- [Table observations](../../apps/multiplayer/test/table-fixture.mjs) and [meeting requests](../../apps/multiplayer/test/desk-fixture.mjs) supply example records. Campaigns, schedules, the CRM, enrichment, messages and the earlier transcript are fictional. No live connection, provider approval or permission to contact a buyer is granted.
- The [automated handoff](../../apps/multiplayer/test/browser/hand-off.mjs) drops the response to a successful save, retries the same key and checks both time zones. If you see **Confirmation lost**, use **Retry save**. The deliberate interruption requires a test driver.

## Restart, reset or stop

To see the open callback become **Overdue**, advance the clock to 21 December with `npm run demo -- --clock=2026-12-21T08:00:00Z`. Close the rep window before stopping or restarting the service. Run these commands from the same checkout.

| Command | Result |
| --- | --- |
| `npm run demo -- --clock=2026-12-15T08:00:00Z` | Set both business clocks to the next day. Refresh the viewer. Session expiry and signature checks use real time. |
| `npm run demo -- --restart` | Restart the service and cluster with saved data. Reopen the browser and dashboard. |
| `npm run demo -- --stop` | Stop the managed service, worker, demo dashboards and cluster. Run `npm run demo` to return. |
| `npm run demo -- --reset` | Delete this demo pair’s records and scratch homes and create a fresh pair. Use this after session expiry or interrupted provisioning. |
| `npm run demo -- --teardown` | Remove the pair and stop the service. Remove the managed cluster and environment if no other test companies, databases or extra files remain. Keep dependencies, the build and separate test outputs. |

On a headless machine, `npm run demo -- --open=fern --headless` checks Casey’s session and closes the browser automatically. For a full [lifecycle test](../../apps/multiplayer/scripts/test-demo.mjs), run `node scripts/test-demo.mjs` in a fresh checkout before provisioning any companies.

If startup fails, check `.data/team/app.log` and `.data/team/postgres.log`. If a port is busy or a folder is unrecognized, leave other processes alone and use a clean checkout with free ports. After editing app source, stop the demo, run `npm run build` and start it again. [Investigate a stalled run](execution.md#investigate-a-stalled-run) before replaying a signup.
