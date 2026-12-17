# GTM Brain for teams

**Did anyone reach Nolan, and who’s calling him back?** Casey did. He owes Nolan a call on Friday. Jo owns the deal. Only the rep’s report confirms the conversation. The introductions, feedback and CRM task have their own evidence.

[Try it with two fictional companies](demo.md) · [Run the service](../../apps/multiplayer/README.md) · [Standalone plugin](../../README.md#work-alone-with-the-plugin-on-main)

## Work as a rep

Start with [the call and the failed campaign](product.md). In the browser, open **Operating Day**. Inspect the sources, report the outcome once and pick the callback date. Nobody needs to keep a Codex session running. For a second example, [prepare Nina’s meeting](meeting.md) and see what changes if a buyer misses the call.

## Change the score

The team demo supplies an enrolled Fern & Co engineer and an active [rule](contracts/inbound.json). Fern qualifies a verified score of at least 80. East Works uses a category. The service owns the published rule and checks the engineer’s rights. The existing `workflow` tool also continues to manage local folder workflows separately.

With the matching engineer profile, use the company folder in Codex. The sample commands in the [exercise](demo.md#change-the-rule) drive the same tool without a model or sign-in. An ordinary Codex profile cannot reuse the scratch enrollment automatically.

| Ask in Codex | What to check |
| --- | --- |
| “Show the team intake rule and its first run.” | `team_status` returns the company, version, minimum, digest and earliest visible run. Confirm Fern. |
| “Save and test a draft with a minimum score of 90. Leave the current rule running.” | `team_preview` with `minimum` 90 writes the shared draft. A score of 85 now falls outside criteria. Check the recipient, missing source and uncertain identity. No external actions run. |
| “Publish this tested preview.” Include the exact returned ID. | `team_publish` with `preview` verifies the digest and grants. An edited draft requires another preview. Publication starts routing even if previously paused. |
| “Show the first run for this version.” | Submit [Fieldnote](../../apps/multiplayer/demo/fieldnote.json) with the signed fixture sender. `team_status` shows its run and decision. The owner has a disposition, with no new contact request. Nolan’s earlier run stays linked to version 1. |
| “Pause team routing.” | `team_pause` leaves assigned work in place. New accepted submissions get human triage. `team_resume` lets waiting runs recheck permissions and their original versions. Review triage separately. |

Recover from a lost reply by reading status. Publishing the same preview again returns the original publication. Check the current version before trying a different edit. [Follow a stalled run](execution.md#investigate-a-stalled-run).

The demo sets up the company, identities, sessions, device links, sample connections and first publication in code. Changing providers, arbitrary rules and onboarding real users still need engineering work. The sample has no live write grants.

## Operate and review

- [Build, test and restore the service](../../apps/multiplayer/README.md)
- [Read what the checks prove](checks.md) and [what still needs a provider](providers.md)
- [See the product requirements](acceptance.md), [native integration requirements](native-integration.md) and [completion rules](workflows.md)

## Architecture and contracts

[Who works where](architecture.md) · [Retries, hosting and tradeoffs](execution.md) · [Publication schema](contracts/publication.schema.json) · [Sample publication](contracts/inbound.json) · [Suggested script schema](contracts/script.schema.json) · [Script example](contracts/script.json)
