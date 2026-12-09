---
name: gtmb-clean-crm
description: Review and classify new or existing CRM contacts in batches. Trace acquisition sources, check duplicates, assess fit and relationship strength, and propose an owner and next touch in Attio or HubSpot.
metadata:
  author: Mateusz Sekta, Vanderbuild (original lesson)
---

# Clean CRM

Adapted from **01 · Clean CRM** by **Mateusz Sekta, Vanderbuild**. Run this after mapping your fields with [CRM fields setup](../gtmb-crm-fields/SKILL.md), or bring an existing field map and routing rules. A first run can produce a partial review with only CRM read access.

## Select the batch

Resolve the connected account and the requested scope. Read its field definitions and the team's CRM operating rules, including client and partner lists, ICP, segments, owners and follow-up rhythms. Resolve equivalent fields by meaning. Use query and document to retrieve existing Brain decisions and the CRM operating rules. Ask once about a missing rule that affects multiple rows. Continue reviewing fields with sufficient evidence.

For a pilot, review the ten newest contacts. For a backlog, start with the 50 most recently active contacts whose relationship type is blank. Honor a requested full list, including already-classified people if requested. Use the provider's pagination. If the CRM cannot sort by last interaction, fetch all matching pages, sort dated records locally with most recent first and record ID as a tie-breaker, and put undated records last. Label incomplete coverage and count distinct IDs.

Read the [classification method](references/method.md) for each row. Audit identity, acquisition, fit, relationship type, strength, tags and routing in that order.

## Review and apply

Return one review row per record with stable ID, current and proposed changes, field-level reasons, evidence pointers and missing decisions. Attach a concise proposed CRM note with the reasons. Group by work domain for comparison when useful. Keep unrelated personal-mail users separate. Show the extent of evidence checked, including any inaccessible sources. Put the plan in chat or the requested private file. If the operator asks to share the plan in Slack, use their designated review destination. Review mode leaves CRM and Brain records untouched. This workflow sends no outreach.

Apply only the changes the operator selected for the named account and batch, using the [CRM write procedure](../gtmb-use-brain/references/crm-writes.md). Recheck stale values against the review snapshot before applying. Preserve unrelated fields, associations, activity and pipeline stages. Confirm each result from returned values or a read by ID. After interruption, reconcile verified, pending and conflicted IDs before retrying. Avoid duplicate notes on retries. Show CRM results separately from local choices and any authorized Brain identity or decision updates. A CRM write cannot establish that a Brain update succeeded.

For a backlog, continue in approved batches of 50. Carry unresolved records forward with the missing evidence and advance past them. Stop when every eligible ID has a verified outcome or an explicit hold. For recurring intake, Mateusz recommends reviewing plans for a week first. When asked to schedule, use a new-contact trigger if the host supports one or an hourly scan of newly created records. Checkpoint the creation time and IDs at the boundary, retain unresolved IDs, and advance only after recording the batch outcome. If scheduled connector access is unavailable, the same prompt works manually.
