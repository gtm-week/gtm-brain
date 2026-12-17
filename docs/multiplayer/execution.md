# Follow a signup and recover a lost save

[Team guide](README.md) · [Data and access](architecture.md) · [Provider gaps](providers.md)

If you see **Confirmation lost**, leave the report unchanged and choose **Retry save**. Expect one callback. The signup worker may have finished well before Casey called Nolan. The browser save has its own recovery path.

## Worked example

![Casey saves a Friday callback. PostgreSQL commits the report, callback and receipt. After a lost reply, the browser repeats the same report and key. The service checks access and returns the original callback.](diagrams/retry.svg)

The [browser test](../../apps/multiplayer/test/browser/hand-off.mjs) records “No answer. Left no message.” against `call-first`. An attempt leaves the call open. Casey later saves this report.

> Reached Nolan. He was presenting and requested a call Friday at 10. Feedback is still open.

1. The browser posts to `/api/v1/companies/{company}/work/call-first/outcomes` with an `Idempotency-Key`, the work revision, exact words, occurrence time and callback time. Friday, December 18, 2026 at 10:00 in `Europe/Vienna` is 09:00 UTC. The record keeps the zone.
2. The [command handler](../../apps/multiplayer/lib/commands.ts) checks assignment, reporting rights and open work. It saves the outcome, fulfills the contact obligation and creates `callback:call-first` as the callback’s business key. If Nolan asks for no callback, **Reached · no callback** records the conversation without creating one.
3. The [transaction](../../apps/multiplayer/lib/db.ts) stores a receipt referencing the original IDs and revisions. The test discards the first successful response. **Retry save** repeats the same key and payload. The API checks access again and reads the permitted original versions. Reusing the key with a different payload returns 409. A new key with a stale revision also fails.
4. Check for one attempt, one reached report and one open callback owned by Casey. Feedback needs proof for the specific obligation. CRM closure needs an independent read. If access has changed, stop and check the assignment before editing again.

## One immediate lead from receipt to handoff

At Fern & Co, the [input](../../apps/multiplayer/demo/nolan.json) has event ID `signup-two`, submission ID `second`, revision 1 and score 85. The [sample publication](contracts/inbound.json) accepts scores from 80 through 100 up to 168 hours old. Casey’s existing assignment is part of the fixture. The worker reuses it.

| Boundary | What the application does | If repeated or interrupted |
| --- | --- | --- |
| [Signed intake](../../apps/multiplayer/lib/intake.ts) | Verify the signature over the timestamp, connection and raw body. Require a timestamp within five minutes of wall time, parse the form and match the connection. In one transaction record delivery, submission, owned intake and, when eligible, a run and pending start in `brain.outbox`. | Company, connection and event ID identify a delivery. An identical retry returns the prior receipt. Changed content under the same event ID or submission revision needs reconciliation. |
| [Dispatch](../../apps/multiplayer/lib/dispatch.ts) | After commit, request an immediate SDK start with company and run IDs. A 202 response acknowledges intake. | If the process dies before acknowledging the start, the worker can request another. Multiple SDK starts can refer to one logical run keyed by submission. |
| [Worker](../../apps/multiplayer/lib/engine.ts) | Claim the run, read the pinned rule and current eligible input, then commit a decision, handoffs and intake closure together. | Check the claim generation, expiry, company epoch, run state, grants and source revisions before committing. A newer input can queue reevaluation. An obsolete worker cannot replace the decision. |
| [Handoff](../../apps/multiplayer/lib/intake.ts) | Serialize work creation by company and business key. Contact work uses account, kind and cycle. A callback refers to its parent work. | Two submissions can retain distinct answers and share one obligation. A matching active campaign creates an internal stop review keyed by account and offer. External delivery remains unverified. |

### History and live events

The company clock and cutover time determine eligibility. Older submissions stay in history. Future events go to timing review. A redelivery keeps the original classification. Source revision orders changes to **one** submission. Observation time orders account score updates across submissions. An old imported 20 must leave a newer 90 in place.

The demo exercises interrupted imports with synthetic pages. A real importer would need its own checkpoint per stream, a record of gaps and reconciliation with live events during backfill.

### Publishing and pausing

The engineer’s preview saves a changed draft and evaluates [known cases](../../apps/multiplayer/lib/policy.ts) without external effects. Publish checks the tested draft revision and digest, grants, recipient and active owners. A stale preview needs a fresh test. The engineer can raise the minimum to 90 and submit [a fresh 85](../../apps/multiplayer/demo/fieldnote.json). Expect `outsideCriteria`. [The workflow check](../../apps/multiplayer/test/rule.mjs) also verifies the earlier run keeps its publication.

Pausing stops new dispatches. A new eligible submission still gets human triage. It has no run to replay on resume. A run encountering a pause or missing grant at claim or finish waits. Resume requeues waiting runs for fresh checks. Already committed calls, deadlines and callback owners remain in force. A publication binds policy data. Keep code compatible with in-flight versions when upgrading.

## Which system retries?

**Workflow SDK.** [The inbound workflow](../../apps/multiplayer/workflows/inbound.ts) uses three durable steps, `claim`, `read` and `finish`. Under the [default policy](https://workflow-sdk.dev/docs/foundations/errors-and-retries), a step that throws an ordinary error can run once plus three retries. Completed step results are available on replay. A returned business outcome such as `waiting` ends that attempt normally. A fatal error skips the usual retry loop.

**GTM Brain.** The [service timer](../../apps/multiplayer/instrumentation.ts) attempts recovery every two seconds while running. Unacknowledged starts become eligible again after five seconds. An acknowledged run still queued after 30 seconds becomes eligible again. Running claims expire after 30 seconds. Recovery checks use wall time for leases and the company clock for overdue work. An escalation records the breached obligation and fallback. It leaves the obligation open. Actual recovery time depends on queue load and process availability.

**Business history.** Inspect records, versions, deliveries, commands and the outbox in `brain_m1`. The separate `workflow_m1` database holds queues, events and step inputs and results. Protect both databases. The SDK can persist decision inputs such as scores and references. A successful runtime step cannot establish that Nolan answered, a message arrived or a provider changed its records.

**AI SDK.** The demo uses deterministic rules and fixtures. The [AI SDK](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data) could generate structured meeting suggestions with `generateText` and `Output.object`. The [sample output](contracts/script.json) and [schema](contracts/script.schema.json) illustrate a proposal. Before adding a model, restrict inputs by audience, verify every citation against current evidence, reject invented promises and fall back to facts if validation fails. A model would have no sending or assignment authority.

## Investigate a stalled run

Start with the company, receipt, submission ID and run ID. Keep payloads, tokens and transcript text out of logs.

- **No run.** Check history, future timestamps, publication and pause state. Find the owned intake before considering another event.
- **Queued or running.** Compare the outbox acknowledgement, last attempt, worker heartbeat and lease. Restart the same service with the same databases. If a start was acknowledged but no claim appears, inspect SDK history for that runtime ID. Escalate a stuck run to the operator.
- **Waiting.** Check grants and active fallback membership. Repair the underlying issue before resuming.
- **Succeeded.** Follow the decision’s handoff IDs or terminal reason. An overdue callback still needs attention.

The [decision tests](../../apps/multiplayer/test/decision.test.ts) cover a misdirected signature and an acknowledged start without a claim. The [restart test](../../apps/multiplayer/scripts/restart-test.ts) kills its own service after intake and after SDK start before acknowledgement. Expect a single decision and follow-up after recovery. See [the operator guide](../../apps/multiplayer/README.md) for the isolated test environment.

## Self-hosting and deployment decisions

To run the current service, follow the [local instructions](demo.md#start-from-a-clean-checkout) on a trusted, isolated machine. Keep loopback binding. The demo uses PostgreSQL trust authentication and generated sessions. Anyone who can reach the database could impersonate a database role.

The [database setup](../../apps/multiplayer/scripts/demo-db.mjs) applies [application SQL](../../apps/multiplayer/migrations/) to `brain_m1` and bootstraps the SDK schema separately. Start the Next.js Node service with its worker enabled. Keep `workflow` and `@workflow/world-postgres` in [package.json](../../apps/multiplayer/package.json) on compatible versions. Preserve both stores on restart. The [restore test](../../apps/multiplayer/scripts/restore.mjs) copies a stopped component cluster, starts it on a private socket and compares table contents before and after replaying migrations. This checks local data recovery. A hosted restore must also reconcile pending work and enforce later revocations before accepting traffic.

| Choice | Reason and cost | Simpler option and when to reconsider |
| --- | --- | --- |
| Folder plus PostgreSQL | Preserves standalone editing and makes concurrent handoffs transactional. Requires explicit ID links and recovery of separate stores. | Use the folder alone until multiple people need current work while an author is away. |
| Workflow SDK with [Postgres World](https://workflow-sdk.dev/worlds/postgres) | Durable steps on infrastructure the operator controls. Requires a long-running process, queue schema and monitoring. | A database job queue can handle a single short transaction. Reassess the SDK if the work stays that simple. |
| Company timer | Recovery and overdue checks run without Codex. The process needs supervision. Expected schedule slots and skipped reviews in the demo are fixtures. | Review manually for a small pilot. Add an independent scheduler and heartbeat monitor before making uptime promises. |
| Proposed [Supabase Auth](https://supabase.com/docs/guides/auth) and managed Postgres | Could supply verified identities and managed storage. Requires mapping verified subjects to memberships, testing [row policies](https://supabase.com/docs/guides/database/postgres/row-level-security) and budgeting for operations and recovery. | Keep an existing identity provider and Postgres if available. Decide after testing invitations, revocation and restore. |
| Proposed [Vercel Workflows](https://vercel.com/docs/workflows) and Next.js hosting | Managed dispatch could reduce worker maintenance. It changes runtime storage and billing and requires replacing the in-process timer with authenticated scheduling. | Keep the long-running self-hosted service. Compare with a hosted trial after restart, latency, cost and data-location checks. |
| Optional AI SDK | Could draft questions from permitted facts. Adds model cost, latency, disclosure risk and citation checks. | Keep the factual brief until a controlled evaluation shows an improvement. |

Neither network deployment is ready for customer data. A self-hosted production build also needs TLS, verified login, scoped credentials, authenticated webhook and worker endpoints, access revocation, retention enforcement and tested backup recovery. The [gap table](providers.md) identifies which parts are still proposals.
