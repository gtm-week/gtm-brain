# Native GTM Brain integration

[Acceptance cases](acceptance.md) · [Runnable checks and limits](checks.md) · [Run the service](../../apps/multiplayer/README.md)

These are requirements for a release. The service, browser, plugin protocol, Codex host and an ordinary model conversation require separate evidence.

## Product commitments

One GTM Brain, one GTM Brain MCP server and one dashboard. The engineer works in the usual company folder and linked projects. A rep works in a browser even when the engineer's machine is off. Users never select a storage system, install a second team server, choose a persona or navigate to another app to finish work.

- Keep the plugin entry point in [the manifest](../../plugins/gtm-brain/.mcp.json). Exercise its [existing server](../../plugins/gtm-brain/server/server.mjs), including ordinary query answers, account briefs and open_dashboard. No second registration, special training tools or bridge process in the acceptance path.
- Keep the existing dashboard launch and links. Give it a light Operating Day and one navigable set of account, campaign, evidence, activity and Brain views. Use the same components in the authorized browser and embedded dashboard. Preserve search, dates, filters, project context, return navigation, unsaved work, configuration, entities, memories, skills and workflows. Preserve the three local editors and their guards.
- Keep contexts, memories and entities, company-defined kinds, stable IDs, append-only history, project pointers, rules, approvals, skills, existing authorship and local workflow behavior. Unlinked folders must work without the service. Keep the existing open-source and self-hosting boundaries.
- Reuse the company API, Postgres, durable work, revisions and retry handling behind the product. Keep service dependencies outside the plugin runtime. Start with one explicitly linked synthetic account and new service-owned activity. No migration of existing local files, automatic copying of reports into Git, or duplicate writers.

## Evidence required

### A. Rep to engineer

Use two companies and separate user sessions. Stop the engineer's local processes. Start with a signed synthetic signup, exercise duplicate delivery and show the assigned work, prior evidence and separate task and deal owners. Open the rep's day directly. Three introductions were sent. Whether the buyer responded is initially unknown.

1. Log an attempt, then a reached call with exact wording and a callback chosen by the rep. Save one private item snooze and one team report. Lose the response after commit and repeat with the same key.
2. Restart the engineer's Brain. Ask what happened and what remains open using the real query tool from a scratch company folder and a linked project. Include a case with no local notes. Read the brief and open the same account through open_dashboard. The answer must contain the permitted report without naming a backend.
3. Match company, entity, work ID, outcome ID, revision, actor, exact wording, evidence and occurrence time across the browser, plugin and service. Check one callback ID, owner, due time and zone. Repeat with a non-Friday date and a different offset. Keep feedback and CRM verification open until independently resolved. Keep the snooze private and other items visible.
4. Distinguish testing with local engineer processes stopped from proving operation on separate machines. Record real host verification separately from protocol tests.

### B. Returning after a week

Reconcile a fictional 72-entry campaign with 53 completed, 9 failed, eight excluded and two stopped. Duplicate completion yields one review and zero enrollments. Trace a failed entry through its run, evidence and definition, then return to the same entry. Show a campaign without an associated run. Separate campaign totals from assigned tasks.

Compare normal Codex answers and dashboard results for historical failures older than 14 days, a future occurrence, a confirmed missed start, missing scheduler evidence, a conflicting fit score and an incomplete source refresh. Keep unaffected work usable. Show last verified coverage. Missing data cannot establish that nothing happened.

### C. Isolation, recovery and release

- Reject ambiguous identities, wrong companies, absent grants and stale edits. Resolve shared facts by verified IDs under current permissions. Keep private questions, local paths and files off the service.
- Revoke evidence and membership independently. Check subsequent reads, derived text and totals, history, retries, stale responses, search, capture, exports and already open views. Never place restricted content in saved dashboard files, indexes, logs, nightly capture or Git. Test unrelated capture still works.
- Disconnect and reconnect. No offline fork of a shared record. Preserve the accepted callback once. Confirm standalone reads, linked projects, manual workflows, document, entity and memory edits, approvals and supported file layouts. Verify that disabling the integration leaves local files usable and preserves team history.
- Keep any training controls in tests. Serve only permission-filtered records to a browser. Do not serve a generated local snapshot, local edit token or owner-only console remotely. Use fictional data for the isolated build.

Report each check as passed, failed or untested with evidence and build revision. Show the working dashboard and the ordinary Codex read of the same outcome. A green API suite alone cannot establish this result.
