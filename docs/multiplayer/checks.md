# What the checks prove

[Run the checks](../../apps/multiplayer/README.md) · [Required behavior](acceptance.md) · [Connections and permissions](providers.md)

The local suite uses fictional companies, the built service, PostgreSQL, the Workflow SDK and the actual plugin. The browser test drives Chromium. **Controlled** means the check uses local events or fault injection. **Partial** identifies the missing part of the requirement. **Disabled** means the suite checks refusal or absence of an effect. It cannot certify a provider.

## Where to look

From `apps/multiplayer`, `npm test` runs [API cases](../../apps/multiplayer/test/api.test.ts), [decisions](../../apps/multiplayer/test/decision.test.ts), [policy](../../apps/multiplayer/test/policy.test.ts), [reads](../../apps/multiplayer/test/activity.test.ts), [meetings](../../apps/multiplayer/test/meeting.test.ts), [tables](../../apps/multiplayer/test/records.test.ts), [signals](../../apps/multiplayer/test/operations.test.ts) and [standalone setup](../../apps/multiplayer/test/standalone.test.ts). Case IDs also appear in the runner output.

`npm run test:native` runs the [signed fixture](../../apps/multiplayer/test/native.mjs), [handoff](../../apps/multiplayer/test/browser/hand-off.mjs), [meeting journey](../../apps/multiplayer/test/browser/recovery.mjs), [refresh races](../../apps/multiplayer/test/browser/refresh.mjs), [rule changes](../../apps/multiplayer/test/rule.mjs) and [access checks](../../apps/multiplayer/test/access.mjs). The [Codex app-server check](../../apps/multiplayer/test/native-host.mjs) runs only with a disposable `TEST_CODEX_HOME`. [Capture tests](../../plugins/gtm-brain/test/capture.test.mjs) and [question tests](../../plugins/gtm-brain/test/company-activity.test.mjs) run in the full plugin suite.

## One day

| ID | Check and expected observation | Boundary |
| --- | --- | --- |
| A1 | Standalone setup, API A1, access. Repeated import keeps one item. Disconnect leaves local work usable. | Partial. Synthetic linking only. No real device enrollment. |
| A2 | API A2, reads and handoff. The accepted change says three teams. A comment about four leaves the claim at three. | Controlled. Two sessions on one machine. |
| A3 | API A3, reads and refresh races. Preserve the losing edit for review. Remove withdrawn text from current answers and retain authorized versions. | Controlled. |
| A4 | API A4, decisions, reads, access, refresh and capture. Deny a redirected signature, cross-company IDs, removed membership, changed pages, private evidence, stale tabs, history, search and export. Check transcript capture, logs and local files. | Partial. Model prompts use a test double. No production tracing or notification transport. |
| A5 | API A5 and decisions. Repair an interrupted page. Old 20 cannot replace fresh 90. Quarantine future events. An ambiguous form cannot choose a verified account by ID. | Controlled. No live backfill. |
| A6 | API A6, decisions and rules. Preview alone leaves routing unchanged. Reject stale, unsupported or competing publication. Pause leaves owned triage. | Controlled. Only the numeric minimum has a team editing action in Codex. |
| A7 | API A7, decisions and handoff. Reject invalid signatures. Two deliveries create one run and reuse Casey’s existing assignment. | Controlled. Stopped engineer process. Physical shutdown on another machine remains untested. |
| A8 | API A8, decisions and `npm run test:restart`. Crash before dispatch or acknowledgement. Recover an unclaimed start and reject a late worker. | Controlled local process kills. |
| A9 | API A9 and decisions. Different score and category policies, alternate reader, active owner preserved, departed staff reassigned to duty. | Controlled. The CRM stays authoritative. |
| A10 | API A10 and weekly handoff. Keep the last good check, the missing review and the failed source distinct. Reject stale suggestions. | Controlled schedule observations. |
| A11 | API A11 and handoff. Three introductions sent, phone unavailable, separate owners and an open CRM task. | Controlled records. No recipient reply presumed. |
| A12 | API A12, handoff, decisions and refresh. One attempt, one conversation, one callback across a lost reply. Verify exact evidence and time in Vienna and New York. No callback when none requested. | Controlled. The rep reports the call. No dialer. |
| A13 | API A13 and decisions. An overdue item escalates once. Only the named promise closes with feedback proof. | Controlled. CRM confirmation remains separate. |

## Decision table

Use `npm test`. The policy tests evaluate fixed inputs. The API case **decision table through signed webhook** sends real requests to the local service. The decisions suite repeats concurrency and delayed evidence cases.

| Input | Observation | Check |
| --- | --- | --- |
| 80, including exactly 168 hours | Follow up | Policy and API |
| 0 or 79 | Disposition preserves value | Policy and API |
| Missing, 101, stale or future | Review with reason | Policy and API |
| Ambiguous with 99 | Identity review, no merge | Policy, API and A5 |
| Current booking without score | Use booking, no invitation | Policy and API |
| Same offer, score missing | Urgent local stop review and qualification review | Policy, API and A7 |
| Different offer | Flag overlap, keep permitted handoff | Policy and API |
| Repeated delivery | One business run | A7 and A8 |
| Separate signup in an open cycle | Two submissions, reuse open contact work | API and A7 |
| Historical signup | Retain history only | A5 |

## Meetings, campaigns and external actions

| ID | Runnable evidence | Remaining work |
| --- | --- | --- |
| B1 | API B1-B5 checks simultaneous slots, repeated confirmations and per-host briefs. | Partial. Provider delivery and a representative timing study. |
| B2 | Meetings, API B1-B5 and migration 005 cover older revisions, reassignment, cancellation, stale commands and restricted recordings. | Partial. Recurrences, late model output and provider reminders. |
| B3 | Meetings B3/B6 uses a factual brief with source restrictions and rejects unsupported fields. | Partial. Live model citation review and late-booking readiness across a population. |
| B4 | API and meetings compare stored segments, role changes and revocation. | Partial. Real provider export completeness, permitted retention and deletion from backups. |
| B5 | Meetings and the browser exercise separate invitations, missed calls, attendance and partial, failed or ambiguous capture. | Partial. Off-calendar matching, splitting recordings and provider task reconciliation. |
| B6 | Meetings B3/B6 reject unsupported instructions, ownership and effect fields. | Partial. No live model or mailbox. |
| C1 | Tables, handoff and meeting journey show two older campaigns, a verified row, held matches and an absent run. | Partial. Live two-way backfill and transfer reconciliation. |
| C2 | API C2 checks 14/3/2/1 and partial import. Decisions test reordering. Handoff checks Harbor 53/9/8/2, one review and zero enrollments. | Controlled. No vendor enrollment. |
| C3 | Signals, tables and meetings C3/C4 keep an unconfirmed subject separate from the introducer. | Partial. Automatic relationship-based suggestions and their removal. |
| C4 | API A10, meetings C3/C4 and weekly handoff separate mail failures, drafts, open replies, missing data and schedule gaps. | Partial. Matching a verified live reply to its exact thread. |
| C5 | Meetings C5 preserves general 14-day terms. A 30-day proposal reviewed then changed to 21 days needs review again. | Partial. Automated policy conflict detection and buyer-specific compiled briefs. |
| D1 | API D1-D5 refuses CRM assignment. A9 checks the local owner. | Disabled. No remote write, read-back or lost-response reconciliation. |
| D2 | API D1-D5 refuses sending invitations. B1-B5 checks confirmed bookings separately. | Disabled. No provider send receipt. |
| D3 | API D1-D5 refuses a provider stop. A7 checks one same-offer review and local block. | Disabled. Provider queue cutoff and actual prevention untested. |
| D4 | API D1-D5, A6 and grant revocation reject unsupported actions, edited drafts and invalid grants. | Disabled. No actual provider approval or dispatch. |
| D5 | Runs, weekly query and access tests show five qualified people, two drafts, zero enrollments and zero sends on a successful run. Removing the report hides the totals and the open review. | Controlled historical report. Live delivery remains disabled. |

## Timing

`npm run benchmark` requires the component setup. It signs 100 submissions across two companies in ten concurrent groups of ten. Both interrupted history fixtures resume during the fourth group. Visibility measures from the start of the local request through the first authorized day read containing the submission and owned intake. Assignment measures from receipt to the worker’s owned decision. The test verifies an actual contact owner for every result. Existing work can serve several signups.

Use the nearest-rank median and 95th percentile in `output/benchmark.json`. Inspect the individual miss counts against five seconds for visibility and sixty seconds for assignment. A timeout or failed assertion invalidates the run. These figures exclude screen paint, internet latency, paid providers and human reading time.

## Before release

Keep live writes disabled. Repeat the [native contract](native-integration.md) on separate machines and observe a rep without coaching. Record completion time and help needed. Verify sign-in, device removal, monitoring, restore and approved retention on the intended host. A browser recording or direct MCP response cannot establish those results.
