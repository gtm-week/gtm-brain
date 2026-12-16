# Who can see and change Nolan’s account?

[Team guide](README.md) · [Retries and recovery](execution.md) · [Connections and permissions](providers.md)

Casey opens **Operating Day** in a browser and reports reaching Nolan. Jo can close Codex during the call. On the next authorized read in the linked folder or project, Jo sees the report and Casey’s callback. Feedback and CRM completion still need independent evidence.

![Casey sends the report and callback time from Operating Day to the company service. Jo’s plugin reads permitted activity for Codex. Private reviews stay on Jo’s device.](diagrams/people.svg)

## Follow the data

| Where | What runs there | What persists |
| --- | --- | --- |
| Casey’s browser | The [workspace](../../apps/multiplayer/ui/workspace.jsx) reads company activity and calls the company API. Casey needs a session. Codex can be closed. | The browser holds a session cookie. A saved report belongs to the company. Treat an unsaved draft as temporary. |
| Jo’s Codex session | Jo asks a question, opens a brief or tests an inbound rule. The existing [MCP server](../../plugins/gtm-brain/server/server.mjs) exposes the plugin’s tools. | Answers may appear in chat history. GTM Brain excludes marked conversations from automatic [capture](../../plugins/gtm-brain/lib/capture.mjs). |
| Local plugin | Resolves the folder and project, reads local knowledge, checks the link and fetches activity. The embedded dashboard uses the same workspace as Casey plus the folder editors. | Local files and Git history stay under the folder’s own access rules. Device credentials and the optional private review database live outside it. |
| Company service | Next.js checks the session and membership, authorizes commands and returns permitted revisions. | PostgreSQL holds the company’s operational history, including each user’s private preferences. |
| Background worker | A long-running Node process in the service starts the Workflow SDK and checks pending starts, expired claims and overdue work. | A separate database holds the SDK’s queue and step history. See [what survives a retry](execution.md). |
| Outside tools | A form supplies a signed event. Mail, CRM, calendar, campaign, score and recording data come from **fixtures**. | Original systems would retain their own records. No live sync, send, enrollment or CRM write runs here. See [provider gaps](providers.md). |

Stopping the plugin leaves the service and worker running. Closing the laptop **that hosts the demo** also suspends the service. Keeping it available across devices would require an independently hosted service, authentication and network controls.

## Why keep the folder?

The [standalone Brain](../HOW-IT-WORKS.md) can read and write local files without the company service. A **context** groups evidence and rules. A **memory** records a statement, author and sources. A correction adds a record referencing the old one. An **entity** supplies a stable ID for a person, organization or other kind in the company schema. Its brief cites memories. A linked project supplies a local pointer and tag. Skills, approvals, manual workflows and existing editors continue to use the [folder library](../../plugins/gtm-brain/lib/brain.mjs).

For a team, two people can submit changes at once. PostgreSQL can check a revision and save the outcome, next obligation and receipt in one transaction. Work items, runs and receipts track team activity separately. There is no automatic folder migration or second copy of shared reports in Git.

The [device link](../../plugins/gtm-brain/lib/company-activity.mjs) pins the origin, company, user and account mapping. It verifies organization and person IDs and, for a project, its pointer and scope. Names alone cannot join two Nolans. An account read sends the mapped IDs and optional date range. It leaves the question, project path and other files out of the request. A company-wide dashboard can request all activity the user may see.

If a long answer says **Partial results**, append the supplied activity page suffix to the original question. A changed revision invalidates that position. Repeat the original question to start again.

## Which controls write?

For writes, the [local server](../../plugins/gtm-brain/server/dash.mjs) checks the host, page origin, JSON and a per-start token. Scheduled runs cannot use its editors. The team browser has no local edit token.

| Entry point | Who can change what | Who sees it |
| --- | --- | --- |
| Local `POST /document`, `/entity-edit`, `/memory-edit` | A folder user can edit a listed document, entities and relations, or append a memory change through the usual writers. Protected changes still require `approve_change` and **APPROVE**. | Folder readers, including anyone with access to a shared Git remote. |
| Linked [`POST /desk-action`](../../plugins/gtm-brain/server/desk-action.mjs) | The registered review owner can append a private review in the company folder view. The route also forwards a fixed set of preparation and preference commands and can **read** a permitted transcript. | The private review stays local. Forwarded commands use the same company permissions as the browser. |
| [Preparation](../../apps/multiplayer/lib/desk.ts) in either view | Reps and engineers with preparation access can record requests, assignments, booking evidence, preparation, missed calls, attendance with notes, drafts and preferences. Only an engineer can assign a colleague or mark a proposal reviewed. The rep must own assigned work to edit it. | Authorized readers see the preparation history. A review stays internal. Nobody sends the draft. |
| Team browser [account and call forms](../../apps/multiplayer/lib/commands.ts) | Members can add a note, comment or correct a visible claim. Only the assigned, enabled reporter can log the call. Keep, Snooze and Mark as read affect the current user. | Other authorized members see saved company changes on refresh. Private preferences remain per user on the service. |
| Company API and workflow tools | Engineers can preview, publish and pause. Only engineers can use separate API or test paths for conflict decisions, fixture imports and transcript revocation. | A new publication affects eligible future runs. The worker acts under its own company membership. |

### A private review

Jo writes a review against a visible record. The plugin checks the target, references, review owner and current revision and appends to the configured owner-only SQLite file. The review stays out of project views and the company API. A browser snooze, by comparison, lives in a PostgreSQL row restricted to that user. Neither action transfers Casey’s call.

### A shared correction

![Casey changes Nolan’s pilot from two teams to three. The new claim supersedes the first revision. Jo’s next brief cites the source and still has access to the original history.](diagrams/correction.svg)

In the team browser, open Nolan’s account, choose **Correct** and enter “We want to try this with three teams.” The form sends the expected revision and the existing source ID. The service updates `team-count` and appends a version attributed to Casey. The original `pilot-note` still says two. Casey supplied the correction. Nolan’s confirmation remains unverified. **Comment** adds discussion without revising the claim.

A second correction based on the old revision returns 409 and preserves the proposal in a case for review. The API can withdraw the claim with a reason. The [next brief](../../plugins/gtm-brain/lib/company-activity.mjs) marks the withdrawal and omits the withdrawn wording. Earlier evidence can still appear as dated history.

### A CRM task

The [seed](../../apps/multiplayer/lib/seed.ts) links `call-first` and `crm-task` to `crm-task-41`. Three sent introductions establish what was sent. Casey’s report fulfills the contact obligation. It leaves `feedback-first` and `crm-task` open. The component test can supply a simulated read of the closed CRM task. A real integration would need to read that exact task again. Jo’s deal ownership and stage remain under CRM control throughout.

## What happens after a disconnect?

The [API](../../apps/multiplayer/lib/api.ts) authenticates browser cookies or bearer tokens. Each [transaction](../../apps/multiplayer/lib/db.ts) sets a company and actor. [Row policies](../../apps/multiplayer/migrations/) filter records and referenced evidence. The engineer role gives no access to another user’s private rows. Treat the application and database operators as trusted.

Both clients check [activity pages](../../plugins/gtm-brain/lib/activity.mjs) against a signed marker for the viewer, scope and visible revisions. A changed marker or failed page invalidates the read. The dashboard polls again. Previously displayed data, chat replies and copies cannot be recalled.

If company activity is unavailable, check the service, active membership, device registration and project mapping. Reopen the dashboard and read the current work ID before retrying a save. There is no offline queue for shared edits. Removing a link leaves the folder usable and the callback on the service.

## Transcript archive

Standalone meeting findings cite the recorder. Raw transcripts stay there. In the team [recording exercise](../../apps/multiplayer/lib/operations.ts), the service accepts ordered synthetic segments for a confirmed occurrence, checks the count and digest and stores them separately in `brain.call_archive`. Eligible hosts and engineers can retrieve the permitted copy. If the host, time or status changes, [the booking rules](meeting.md#what-this-checks) hold existing text for review. Revoking retention removes the segments. A missed call, a recording gap and denied access require different follow-ups. See [what remains before importing real recordings](providers.md).

## Edit the diagrams

Change the labels and arrows in [render.mjs](diagrams/render.mjs). Run these commands at the repository root.

```sh
node docs/multiplayer/diagrams/render.mjs
node docs/multiplayer/diagrams/render.mjs --check
```

The check compares all three SVGs byte for byte. Keep the text alternatives beside the images in this guide and [the retry example](execution.md#worked-example) in sync. Check each drawing on light and dark pages at 320 pixels and full width.
