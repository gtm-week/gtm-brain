# Workflows and proof of completion

[GTM Brain for teams](README.md) · [Check what works](checks.md)

These are the intended business rules. The review build runs the inbound rule with synthetic sources and supports a score change in Codex. The other sections describe the evidence a future integration must supply. See [verified capabilities](providers.md) before relying on any provider action.

## W1. A lead arrives

**Trigger.** A verified live signup from a website or source that provides event delivery. Independently record each genuine submission, its form version, offer, answers and original time. A retry of that submission has no new effect. Keep richer previous answers and explain conflicting values. Importing past submissions only fills history.

```mermaid
flowchart TD
  A["Live signup"] --> B["Save submission and show in Inbound"]
  B --> C{"Reliable person and offer match?"}
  C -->|No| D["Identity review with owner and deadline"]
  C -->|Yes| E["Check active pitches immediately"]
  E --> F["Protect matching offer and verify stop"]
  E --> G["Read CRM, prior activity and enrichment"]
  G --> H{"Published company policy"}
  H -->|Qualified| I["Keep or assign owner under policy"]
  H -->|Uncertain| J["Give reviewer missing inputs"]
  H -->|Outside criteria| K["Record disposition and reason"]
  I --> L["Offer next step under separate grant"]
  L --> M{"Confirmed booking?"}
  M -->|Yes| N["W2 · Prepare current host"]
  M -->|Waiting| O["Check booking by deadline"]
```

1. Show an actionable card immediately. Use the existing owner if established, otherwise the company's intake queue with a named backup. Include source, arrival time, request and current status. Assign an identity review instead of linking possible matches by name. A duplicate booking email or another RSVP address requires evidence.
2. Start the campaign check as soon as identity and offer are known. Prioritize protection over scoring or text generation. A tentative match can hold Brain-controlled actions for review. It cannot authorize changing another person's enrollment.
3. Reuse current, permitted CRM, meeting, email and enrichment evidence. For missing or expired fields use the configured provider only if available and authorized, including credit spend. Record field source, freshness and failed matches. A missing score is unknown. A score of zero is a value.
4. Evaluate the pinned policy. In the example company, a verified, current score of at least 80 qualifies. A lower score gets a recorded disposition. A missing score, ambiguous identity or conflicting evidence requires review. A second company can use a mapped source classification instead. Preserve prior commitments in every branch.
5. Keep existing ownership by default. A waitlisted deal stays waitlisted. Eligibility, acceptance, attendance, membership, payment and deal stage are separate observations. Avoid creating a deal unless a separate capability and explicit rule require one. An unassigned contact can follow a mapped contact rule. A proposed assignment remains pending until verified in the CRM.
6. In the first milestone, deliver the next step for the rep. With a separately tested grant, a qualified applicant can automatically receive the approved booking link. Check valid recipient, suppression, previous invitations and active booking. Use one invitation per open qualification cycle across repeat submissions. A new cycle needs a new explicit business decision. If send status is unclear, reconcile before further action.
7. A sent invitation creates a booking check, with an owner and deadline. Check the calendar for a confirmed occurrence. On expiry, return a follow-up decision. An expired invitation, a click and an RSVP to an unrelated event cannot create a meeting. If a meeting already exists, go straight to W2.

**Timing defaults.** Measure from verified receipt. Aim for a visible intake card within 5 seconds and a recorded routing decision, owner or specific review within 60 seconds at the 95th percentile. A slow third party leaves an explicit pending check. Measure arrival delay from the source separately. Show polling-only integrations as delayed. Do not promise real-time handling for them.

### Overlap policy for the sample company

| Situation | Immediate action | Proof or fallback |
| --- | --- | --- |
| Someone in a campaign downloads a different offer or replies | Flag the overlap now. Include the campaign, reason and next send time if known. Include it in the next daily review. | An existing authorized sequence can continue under its published policy. Silence supplies no new permission. If the next send precedes the review, surface it as urgent. |
| Confirmed signup for the offer being pitched | Deny any further cold send under Brain's control for this person and offer. Request a stop for affected enrollments under the applicable grant. Other recipients continue. | Read enrollment and send history. Show stopped, pending, already sent, failed or unknown with times. Escalate unconfirmed stops immediately. Preserve the block across retries and repeat signups. |
| Provider queues sends independently | Check whether it can cancel queued messages or consult a block before dispatch. | Advertise prevention only after a controlled race test proves the guarantee up to a documented cutoff. Otherwise disclose the risk, alert the owner and offer the provider link. |

## W2. Prepare a booked conversation

**Trigger.** A confirmed, current calendar occurrence for an eligible host, regardless of inbound, outbound or direct origin. Use a provider occurrence identifier that survives rescheduling. If the provider changes identifiers, require evidence of the replacement before merging. Distinct recurring occurrences get distinct briefs.

- Prepare on confirmation, refresh on a relevant revision and recheck 30 minutes before the start. A late booking starts immediately. Keep one current brief per occurrence. Deliver to the confirmed internal host with the current permitted contact context. An ambiguous host goes to the fallback owner.
- Reuse the history from W1. Include how the relationship began, current deal, earlier discussion, fulfilled and outstanding promises, relevant signals, verified attendance, downloads or visits where available, a suggested opening and questions. Show source dates. Mark unsupported details unknown. A model outage leaves a usable evidence-based brief.
- Rescheduling updates the time and invalidates obsolete reminders. A changed host moves delivery and recomputes access. Cancellation removes it from the active day and cancels future preparation. Recheck the latest revision before publishing a late result. Log whether the brief was available before start.
- A calendar event ending triggers a coverage check. It cannot establish attendance, a call outcome or an automatic promise. Route verified conversations or recordings to W3. Keep unmatched records visible for reconciliation.

## W3. Capture a conversation and follow through

**Trigger.** A reported attempt, a verified conversation, an existing CRM task or new source evidence. A task without a booking gets a call card with context, contact method, opener and reason. Never invent a meeting, missing transcript or join action for an outstanding task.

Reconcile matching provider to-dos, reported promises and CRM tasks with stable references. Keep separate promises distinct even when they concern the same person. An AI suggestion awaits confirmation or authoritative evidence. A person can record multiple next steps for different owners. Confirmed outcomes affect the next eligible brief. Keep a linked CRM status visible until the CRM confirms a change.

Import full permitted historical and new transcripts into the team's database. Preserve source, revision, ordered segments, speaker and timing information where supplied. Verify completeness and read back the stored copy. Distinguish provider unavailable, recording absent, partial text, import failed, unmatched and verified full text. A summary or provider URL cannot satisfy full capture. Reconcile off-calendar calls and recordings spanning several conversations explicitly. See [retention](architecture.md#transcript-archive).

### What closes a loop

```mermaid
flowchart LR
  A["Work due"] --> B["Perform or report"]
  B --> C{"Evidence meets this obligation?"}
  C -->|No| D["Owner and next check"]
  D --> A
  C -->|Yes| E["Close this obligation with proof"]
  E --> F{"Further promise?"}
  F -->|Yes| G["Create linked commitment in same save"]
  G --> A
  F -->|No| H["End with outcome recorded"]
  A -->|Authorized decision with reason| I["Canceled or waived"]
```

| Obligation | Evidence that satisfies it | What can still be open |
| --- | --- | --- |
| Send three introductions | Three distinct, matching sent records, or evidence covering all three recipients | Feedback call, replies and introductions actually accepted |
| Contact a person | Rep's named report of reaching them or a confirmed connected call | Feedback, callback and CRM task. An attempted call alone leaves contact open. |
| Collect feedback | The recorded feedback or explicit disposition by an authorized person | Promised follow-up or corrective action |
| Assign a CRM owner | Fresh read of the intended source record and owner | The owner's work and any separate deal |
| Send a booking link | Verified sent record matching recipient, cycle and approved message | Delivery if unconfirmed, reply and booking |
| Answer a reply | Verified relevant outgoing response after the inbound message on the right thread or explicit decision that no answer is owed | Later replies. A draft cannot satisfy the obligation. |
| Archive a transcript | Independently retrievable full copy with source completeness and integrity checks | Actions discussed in the conversation |
| Review campaign failures | A recorded disposition for each failure or linked follow-up with owner and check | Follow-ups accepted by other people |

An authorized waiver ends the obligation with a reason and actor. Count waived, canceled and fulfilled separately. If evidence is later withdrawn, flag the affected conclusion, reopen the question where necessary and require reconciliation. Never repeat an external action merely because its supporting evidence changed.

## W4. Follow a campaign from audience to outcome

**Trigger.** A permitted provider update or scheduled check. Include campaigns created outside Brain. Separate exact entry IDs from deduplicated people. Preserve provider status, dates and snapshots. Label each link from workbook to entry to reply to meeting to deal as verified, candidate or unknown. A matching email alone cannot prove a transfer. Entry, attempted send, sent message, reply, booked meeting and revenue are distinct.

- During an active campaign, a configured capacity threshold or review date creates one review per cycle. Include remaining eligible people, current exclusions and failures where known. This can happen before completion.
- A verified transition to finished creates a separate review once per campaign execution. For a fictional 20-entry campaign, 14 finished, 3 failed, 2 excluded and 2 stopped. Show all 20, including the three failed entries and reasons. If counts disagree or pages are missing, mark coverage partial and reconcile.
- A duplicate notification updates the review's evidence. It cannot create another review. Reopening a campaign requires an explicit new execution identity to start a new cycle. A provider outage shows last good data with an owner and next check. Never auto-enroll failed entries. A confirmed booking can enter W2 regardless of campaign state.

## W5. Find timely opportunities and missed work

**Trigger.** New evidence or the scheduled team review. Present an opportunity when a dated signal and a supported relationship make an existing open request timely. For example, Orchard expands into a new market. A buyer at Northwind offered to discuss an introduction to Orchard. Surface both sources, the unsatisfied request and a suggested question on Today and in the Northwind brief. Require an explicit relationship across companies. A weak name match stays separate. Suppress stale, resolved or disputed suggestions.

Calculate the [team review](product.md#review-a-campaign) from expected occurrences and source coverage. A failed mailbox check cannot yield “all replies answered.” Distinguish contradictory evidence from information past its review date. A buyer-specific 30-day proposal beside a general 14-day term needs a scoped decision. Show affected work, keep both sources, apply the exception only to the buyer and reopen on a material revision. Route unresolved cases to the configured owner.
