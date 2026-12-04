# CRM fields every agent needs

Method by Mateusz Sekta, Vanderbuild. These are lesson defaults to map to the team's CRM.

Most CRMs have names, emails and deal stages. They miss the fields that say **who this person is to you, how close you are, where they came from and when you should talk again**. Nobody fills these by hand, so the agents fill them, but the fields have to exist first.

## The fields

### On contacts

| Label | Internal name | Type | Values | Filled by |
|---|---|---|---|---|
| Relationship type | `relationship_type` | Dropdown | Client, Potential client, Potential partner, Freelance partner, Ecosystem partner, Good relation | Clean CRM |
| Relationship strength | `relationship_strength` | Number 1 to 5 | 1 we wrote, no reply · 2 they replied once · 3 we talked or met once · 4 regular contact, met in person · 5 sends us business or intros | Clean CRM, then Warm Network |
| Source | `contact_source` | Dropdown | Inbound form, Lead magnet, Event, Waitlist, Outbound, LinkedIn, Referral, Partner intro, Community, Import | Clean CRM |
| Source detail | `source_detail` | Single-line text | The form, list, event or person, e.g. *Berlin waitlist* | Clean CRM |
| Person tags | `person_tags` | Multiple checkboxes | Decision maker, Champion, Connector, Referrer, Creator, Met in person, Former client, Do not contact | Clean CRM suggests, you confirm |
| ICP tier | `icp_tier` | Dropdown | A, B, C | Clean CRM |
| Segment | `segment` | Dropdown | Your own segments, e.g. SaaS 20 to 200, Agencies, E-commerce | Clean CRM |
| Last real touch | `last_real_touch` | Date | Newest two-way email, call or meeting | Warm Network |
| Next touch due | `next_touch_due` | Date | Last real touch + the rhythm of the type | Clean CRM, then Warm Network |
| Re-engagement play | `reengagement_play` | Dropdown | Pick up the thread, News hook, Ask for an opinion, Meet where you both are, Offer the meeting first, Curiosity | Warm Network |

### On companies

| Label | Internal name | Type | Values |
|---|---|---|---|
| Relationship type | `relationship_type` | Dropdown | Same values as on contacts |
| ICP tier | `icp_tier` | Dropdown | A, B, C |
| Segment | `segment` | Dropdown | Same as contacts |

### On deals

| Label | Internal name | Type | Notes |
|---|---|---|---|
| Next step | `hs_next_step` | Built in | HubSpot already has it. Deal Momentum keeps it filled |
| Next step date | `next_step_date` | Date | When the next step is due |
| Stalled since | `stalled_since` | Date | The day the deal passed its stage limit |
| Deal play | `deal_play` | Dropdown | Answer the open question, Send the missing piece, Recap and next step, Bring in a second person, New timing, Close the loop |

## The rhythm per relationship type

Warm Network sets **Next touch due** from this table. Keep it in your rules file and change it to fit you.

| Relationship type | Rhythm |
|---|---|
| Client | Every month |
| Potential client, ICP tier A | Every month |
| Potential client, tier B or C | Every 3 months |
| Potential partner, Freelance partner, Ecosystem partner | Every 2 months |
| Good relation | Every 3 months |

## Stage limits for deals

Deal Momentum treats a deal as stalled once it passes these limits without a two-way touch.

| Stage | Days |
|---|---|
| Discovery done | 5 |
| Proposal sent | 3 |
| Negotiation | 2 |

## Four decisions for the manual trial

1. Clean CRM needs evidence for who pays or partners. Identify the client and partner sources and inspect their inclusion criteria. A view filtered by relationship type shows classifications already entered. Absence from that view alone cannot classify an unknown company. Verify a sample against independent evidence. Agree how individual purchases, complimentary memberships and organizations with both roles count.
2. Agree on fit and routing for the relevant offer: what tier and segment mean on each object, one example where available, and when a person inherits company segment. A shared domain links colleagues to an organization; it does not identify a duplicate person. Preserve explicit owners. Offer an Owner field only if routing requires one. Propose tags for confirmation.
3. Warm Network needs a due-date rule. Ask how an agreed date or window overrides cadence, what starts the clock with no prior exchange, and what happens after a draft versus a sent message. Preserve the wording of a window; distinguish an internal reminder date from a promise. Only a genuine two-way exchange advances Last real touch. Respect Do not contact.
4. Deal Momentum needs actual open stages, stage-specific inactivity limits and an agreed next action. Identify which party owes it and exclude closed stages. Next step date belongs to the action. Offer Expected close date only for a separately agreed overdue-close rule. An unknown closing date stays blank. Trial the flags on a deal before scheduling reviews.
