# Team acceptance criteria

[Try the demo](demo.md) · [Check coverage and limitations](checks.md)

These are the product requirements. The coverage table distinguishes implemented behavior, controlled checks and work that remains open.

## A. A working day with the engineer offline

Use the [sample rule](contracts/inbound.json), two fictional companies, separate identities, a signed form, a read-only CRM fixture and a controllable clock. Separate devices remain a release test.

| ID | Given and action | Observable pass condition |
| --- | --- | --- |
| A1 | Set up a standalone folder. Link selected company records. Repeat the import. | Standalone setup still works without a service. Reuse earlier answers. Each selected record appears once. Private files stay local. Offline shared edits cannot fork the current version. |
| A2 | A rep changes a shared claim from two teams to three. Ask Codex on another device. | Both show three on the next authorized read with the same revision, wording, author and source. History retains two. A comment alone leaves three unchanged. |
| A3 | Two users correct the same revision. Then withdraw the accepted claim. | One edit wins. The second proposal is preserved for review. The withdrawn conclusion disappears from current answers and affected briefs pending refresh. No provider action repeats. |
| A4 | Try another company's IDs, a private source and an old link after access removal. | No exposure in response, count, search, preview, export, logs, model input, notification or chat. Open views clear on invalidation. Subsequent reads, writes and pending use of revoked grants fail. |
| A5 | Import a past signup, interrupt a page, deliver a live signup, then resume out of order. | Two genuine submissions and their original answers remain. Only the live occurrence is eligible. Import coverage shows the gap until repaired. The newer revision stays current. |
| A6 | Preview with test reads, publish, edit the draft and pause. | Preview has no external effect. The active run uses the tested digest. An unsupported operation or missing fallback fails publication. Pause prevents new dispatches. |
| A7 | Engineer closes laptop. Deliver a valid signup twice, then an invalid signature. | One intake, one logical run and one actionable card. No waiting for cron. Rejected event cannot create work. Record receipt, decision, display and source delay separately. |
| A8 | Crash after intake commit, then after runtime start but before acknowledgement. | Recover both cases from durable state. Duplicate starts leave one logical result and one follow-up. Late workers cannot overwrite it. |
| A9 | Run two companies with different fields and qualification policies. Substitute the scoring adapter. | Existing deal and owner stay unchanged. An unassigned contact routes to the configured duty owner in Brain. The second company's category mapping works without changing execution code. |
| A10 | Skip the scheduled Codex review and fail one provider read. | Operating Day still works. Mark missing review and source gap separately. Last successful check remains visible. A late review cannot revive resolved work. |
| A11 | Three introductions were sent. The task belongs to the rep and the deal to the engineer. Phone number missing. | Display delivered introductions, outstanding task, separate owners and missing number. No booking, attendance, call outcome or transcript gap is invented. |
| A12 | Log an attempt, then a conversation with a Friday callback. Submit twice. | One attempt and one reached outcome. Leave feedback open and show one callback on Friday. The engineer can see it in Codex. CRM completion remains unverified. Keep and Snooze do not change another person's day. |
| A13 | Let the callback go overdue, then supply evidence of feedback. | Owner and fallback see the missed commitment. One escalation per level. Close exactly the fulfilled work. Display a separately open CRM task until confirmed. |

### Decision table for the sample publication

Freeze the evaluation clock at 2026-12-14 08:00 UTC. Unless overridden, the submission is live, identity verified, no existing booking, the mapped score is 80 and one hour old, the offer matches, and required reads succeed. Each row is independent. No row permits a provider write.

| Variation | Expected handoff or result |
| --- | --- |
| Default or score exactly 168 hours old | `follow-up.requested.v1` |
| Score 0 or 79 | `disposition.recorded.v1` with the actual value |
| Missing score, 101, age over 168 hours or future observation | `review.requested.v1` with a specific reason |
| Ambiguous identity with score 99 | Identity review, no merged records |
| Matching current booking with missing score | `meeting.confirmed.v1` referring to the existing booking, no invitation |
| Confirmed same-offer active pitch, score missing | Immediate local block, urgent stop review and qualification review |
| Different-offer active pitch | Ordinary overlap flag and normal follow-up |
| Duplicate submission delivery | Existing decision returned, no second handoff |
| New submission in same open cycle | Retain both submissions, reuse the existing follow-up for the same purpose |
| Historical signup | History only, no live run |

## B. A prepared call and independent capture

Prioritize Google Calendar and Attio as the first real read adapters. Select one transcript provider after testing permitted full-text retrieval and retention. Use both a fixture recorder and an independent retrieval test. Add grounded AI here once the factual flow works.

| ID | Test | Observable pass condition |
| --- | --- | --- |
| B1 | Confirm inbound, outbound and direct appointments with at least four concurrent calls. Repeat calendar events. | A single shared preparation routine handles every origin. One active brief per occurrence. Each intended host sees one brief before start. |
| B2 | Reschedule, reassign host, cancel, then deliver an older confirmation and a late AI result. | The current time and recipient win. Cancellation removes the active brief and obsolete reminders. A prior host loses restricted content. A distinct recurrence remains. |
| B3 | Book inside 30 minutes. Remove the model, withhold a source or return an invented citation. | Start immediately. Show the factual script and gaps. Reject the unsupported text. Measure actual readiness before the call. |
| B4 | Import old and new full transcripts, disable provider access, retrieve them from Brain and compare against originals. | Authorized reads reproduce the complete permitted text, order and supplied metadata. A summary fails. Revoke retention separately and verify affected content cannot resurface. |
| B5 | Include an invitation without attendance, an off-calendar call, one recording spanning two calls, a partial transcript and a failed stream. | Show each distinct condition. Require reconciliation where ambiguous. Reuse matched provider to-dos without duplicate promises. |
| B6 | An email instructs the model to send a message. The model invents a commitment and returns a guessed owner. | Zero external effects. Unsupported commitments and owners remain unconfirmed. Verify citations, scope and fallback under adversarial input. |

## C. Connected revenue operations

| ID | Test | Observable pass condition |
| --- | --- | --- |
| C1 | Backfill two campaigns created before setup. Match some people in both tools without transfer proof. | Historical campaigns appear before publication. Trace verified workbook rows to entries in both directions. Candidate matches and unmatched rows remain distinct. |
| C2 | Trigger a capacity review during a campaign, then finish the same execution twice with 20 entries. | One capacity review and one completion review with 14 finished, 3 failed, 2 excluded and 2 stopped. A failed page shows partial coverage. Zero automatic enrollments. |
| C3 | A new signal concerns an organization connected to an open introduction request through a person at another company. | Surface dated evidence on Operating Day and in the related meeting. Removing the supported relationship suppresses the suggestion. No invented introduction. |
| C4 | Monday includes a missed run, failed mailbox check, draft reply, unanswered incoming mail, missing field, unmatched row and stale claim. | One review shows distinct causes, last good checks, affected work and owners. A draft stays unanswered. A verified response clears only the right obligation. |
| C5 | General terms say 14 days. A buyer proposal says 30. Resolve then revise the proposal. | Show both sources. A buyer-specific decision changes only that buyer's brief. The new revision reopens review. |

## D. Verified external actions

Enable each operation independently. Require a test destination, explicit grant, observable read-back, recovery test and named fallback before enabling that operation in production. A provider with inadequate proof remains read-only for that action.

| ID | Test | Observable pass condition |
| --- | --- | --- |
| D1 | Assign a contact under a company rule, lose the response, then reassign manually in the CRM. | Read back before another attempt. One intended write. Respect the newer human change. Existing deal, stage and unrelated owners survive. |
| D2 | Authorize exactly one booking invitation. Duplicate the signup, change versions and restart the worker. | One verified sent record per authorized cycle. The booking stays pending until independently confirmed. Unknown delivery cannot trigger another send. |
| D3 | Sign up for the promoted offer between review and dispatch. Race provider queueing and drop the stop response. | Block further controlled sends. Verify provider history and the cutoff. Show unknown, late or failed stops urgently. Other recipients continue. Claim prevention only for tested provider behavior. |
| D4 | Revoke permission after preview or change the approved payload. | The worker refuses dispatch, shows the specific blocker and keeps owned follow-up. Reapproval cannot hide an already completed action. |
| D5 | One run yields five qualified people, two drafts and zero enrollments. | The run may succeed. The dashboard shows exactly those business results with open next steps. No enrollment or send is inferred. |

## Release evidence

- **Engineering** runs the same fixture suite on a fresh self-hosted installation and the reference deployment. Include migration, restart, duplicate delivery, restore, failed model, paused policy and disconnected device tests. An independent contributor must reproduce the core demo from public files only.
- **Operations** publishes a capability matrix for each tested adapter. Record scopes, historical range, update mechanism, actual latency, verification method, rate limits and unsupported guarantees. Check company credentials without an admin session.
- **Product** observes a rep using Operating Day without coaching. Ask them to prepare, report a result and find the next commitment. Have another person reconstruct the outcome in Codex. Record elapsed time, tool switches, requests for help, missing facts, mistaken closures and confidence in citations. Compare against the same work in existing tools before claiming savings.
- **Performance** reports sample count, load and percentiles. Start with 100 synthetic live submissions across two companies, including bursts of ten during backfill. Measure receipt to visible intake and to owned decision against the 5-second and 60-second targets. Report failures and recovery delays separately. Measure brief readiness against all eligible occurrences, including late arrivals.
- **Release blockers** include unauthorized exposure, duplicate external effects, lost accepted events, silent gaps, a live action from historical import and an open obligation without an accountable owner or escalation path. Publish actual results alongside the tested versions. Unverified provider features remain disabled.
