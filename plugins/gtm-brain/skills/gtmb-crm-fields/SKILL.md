---
name: gtmb-crm-fields
description: |
  Set up relationship and deal fields in Attio or HubSpot and keep the team's CRM operating rules. Triggers: "/gtmb-crm-fields", "set up our CRM fields", "prepare our CRM for relationship follow-up".
metadata:
  author: Mateusz Sekta, Vanderbuild
allowed-tools: [Bash, Read]
---

# CRM fields setup

By Mateusz Sekta, Vanderbuild. Use [the lesson](references/method.md) as the baseline for Clean CRM, Warm Network and Deal Momentum. Work directly from this request or after HubSpot Foundation Stage 5.

If the person asks for the discrepancy first or says "no edits yet", return the audit and stop before any CRM, memory or document write. Resume capture when they give their decision.

## 1. Inspect the starting point

Use the resolved brain and project. Follow [context routing](../gtmb-use-brain/references/context-routing.md). With query and document list/show, look for prior decisions, CRM operating rules, ICP, segments and ownership. An empty brain is a supported start. Proceed to the CRM audit even when every business input is missing.

Read only the selected provider guide: [Attio](references/attio.md) or [HubSpot](references/hubspot.md). Verify the intended account before inspecting its schema. Compare all 17 lesson rows by meaning, object, internal key, type, cardinality, allowed options and write capability. Inspect actual stages, lists/views and field visibility where supported. Show a short before picture with reusable, missing, ambiguous and unverified items. For a complete schema listing, mark an absent field missing. For an exact-key lookup, search for semantic equivalents before proposing creation. When the connector cannot inspect a view, list, layout or permission, mark it unverified and continue. Do not invoke computer_use to complete the audit. Give the person a manual check for any remaining UI-only detail. Preserve existing records and field values.

## 2. Resolve and apply

Explain the next meaningful decision in business terms. Follow [question handling](../gtmb-start/references/questions.md), one question at a time. When the brain says A/B/C and the CRM says A/B, show both and ask which applies. Reuse earlier answers. If ICP is unknown, offer a provisional tier rule, examples to derive one, or deferral. Defer only the dependent field and continue. A deferred tier does not defer a separate segment or require completing an ICP later. Record the narrow choice the person made. Distinguish the team's classification of an organization from the markets that organization serves.

Show the exact account and proposed batch. Obtain the person's yes before CRM writes. Reuse compatible fields, including mappings with different internal keys. After each batch read back definitions and options. After partial failure read the actual state before retrying only missing changes. If blocked by permissions or plan limits, keep verified work and continue independent steps.

## 3. Capture the business logic

Use the four decisions in [the method](references/method.md). As each consequential choice is made, use remember with kind decision in the fitting context. On a correction use supersedes with the earlier decision ID in that same call. Write the person's stated reason as a verbatim quotation inside the decision memory. Copy their exact words, including pronouns, directly from the chat. Explain the question, evidence or alternatives and the practical consequence outside the quote. Before saving, compare the quote with the person's message. Leave a reason unstated if none was given. Mark provisional choices. For a choice made in chat, let remember attach the session source. Add CRM evidence as a direct returned URL or provider:reference. Verify the tool accepted the memory before reporting it saved. On revision append a new decision referencing the earlier one. Keep private examples in the person's brain.

## 4. Keep one current architecture and run a manual trial

Through [documents](../gtmb-use-brain/references/documents.md), maintain one CRM operating rules document for the workspace. Reuse the existing document by reference even when its title includes the provider. Before updating, show the full existing document. For a narrow revision, start from that exact body and replace only the changed passages. Leave other wording intact; do not rebuild the report from the interview. Carry forward every untouched section and unresolved evidence gap, including roster coverage. Compare the read-back with the original and restore any dropped information before reporting success. Confirm the draft using the document workflow, create or update and read it back; save partial progress when fields are deferred. Include:

- Field map: account, object, all 17 lesson rows grouped by object, actual key or missing, type/options, purpose, consuming workflow, reused/created/deferred status. Keep every row visible even in a partial draft.
- Approved and provisional rules for classification, ownership, follow-up precedence and actual pipeline stage limits. Include the reasoning behind material choices and pointers to their decision memories.
- Evidence: source list or view, filter meaning, record checks, coverage gaps and pending decisions. Use only returned IDs or URLs for evidence pointers. If none was returned, identify the connector read, object and key in prose. Separate verified configuration from historical population.
- Readiness for each of the three workflows. Name the missing prerequisite when a workflow is only partly ready.

With the person's chosen sample, trace one classification, one follow-up date and one open deal through the rules. Use read-only examples unless a specific sample write was approved. Check the actual working deal view when possible. Finish with the before/after result, link the document and identify the first manual trial or open decision. On rerun compare the saved map to the live schema, preserve verified choices and resume deferred work. Scheduling, outreach and bulk backfill are separate requests.
