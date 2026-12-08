---
name: gtmb-woodpecker-setup
description: |
  Connect Woodpecker and prepare a first cold email campaign from the brain. Use for
  "set up Woodpecker for me", sender setup, or a Woodpecker campaign draft. Imports
  approved prospects and verifies the draft. The person tests and launches in Woodpecker.
  For outreach copy outside Woodpecker, use gtmb-use-brain.
metadata:
  author: Damian Lilla (Woodpecker)
allowed-tools: [Read]
---

# GTM Brain: Set up Woodpecker

First-campaign workflow contributed by Damian Lilla at [Woodpecker](https://woodpecker.co/).

Prepare the first campaign in English. Follow the shared [question guidance](../gtmb-start/references/questions.md)
for each missing decision. The person tests and starts the campaign in Woodpecker.

Run the numbered steps in order. At each step, reuse information the person already gave
and ask only for the next missing decision. Wait for the answer or for the person to finish
the app step before moving on. An explicit choice to defer a sender or prospect list lets
you continue with a draft. For a performance review, read the requested campaigns with `retrieveCampaignStatistics`
and report the available counts and rates. For a single app task, do only the requested work. A request for a new draft stays on that path even if other drafts exist.

Keep mailbox checks, import results and draft choices in the chat until the draft is verified.
Use `mark_tool` for the connection check and reserve `remember` for the final outcome in step 6.
If GTM Brain raises a question about filing a note, matching a name or linking an entity,
continue the Woodpecker setup and leave that question for a separate housekeeping session.
Ask the person only for decisions, approvals or missing information required for this setup.

Use the GTM Brain and Woodpecker MCP tools for setup. Use attachments,
pasted text, a file-read tool or Node REPL (`node:fs/promises`) for local files. Avoid shell
commands during the walkthrough. If direct file access is unavailable, offer pasted text
or CSV import in Woodpecker. Open a reference only if the requested operation needs detail
beyond the steps below.

## 1. Route and connect

For IF branches or manual tasks, give **Sequence > +** and the relevant condition or
task type. For mailbox connections, daily sending limits and warm-up, give **Settings >
Accounts**. For prospect time zone detection, give **Prospects > Actions > Detect timezone**.
For existing follow-up waits, give **Sequence**. For prospect-time-zone mode and same-domain
auto-pause, give campaign **Settings**. For mixed requests, ask before saving a partial
draft and keep conditional follow-ups out of the linear draft. Use the live tool descriptions
and [capability notes](references/mcp.md#where-to-go-for-unsupported-actions) for other cases.

If Woodpecker's tools are callable, go to the read test. Otherwise ask whether the person
wants to connect. For Claude Code, Antigravity or the CLI, use the [host setup instructions](references/mcp.md#connect-the-hosted-mcp).
In Codex desktop, give these steps together:

1. Open **Settings > Plugins**. If Woodpecker is absent, click **Add** and choose **MCP server**
   from the dropdown. Name it `woodpecker`, choose **Streamable HTTP**, enter
   `https://api.woodpecker.co/mcp/v1`, and save.
2. Open **MCPs**, select **Authenticate** for Woodpecker, sign in to the intended account,
   and click **Allow**.
3. After clicking **Allow**, open a new chat in the same GTM Brain project. Type `$`, select
   **GTM Brain: Set up Woodpecker**, and send. The new chat can verify the connection and
   check the sender mailbox.

End the turn after giving the handoff. If they report that the tools are still missing in
the new chat, ask what the Woodpecker entry shows in **Settings > Plugins > MCPs**. For CLI hosts,
see [host setup](references/mcp.md#connect-the-hosted-mcp).
Never run the login yourself. Never ask for a Woodpecker API key or offer the Docker server.
Keep Woodpecker secrets out of brain records, files and commits.

For a standalone account, omit the company ID. For an Agency client, use `listCompanies`
to resolve the intended client and pass that `companyId` on every account-scoped call after.
Verify a read in that client before writing. If a needed data tool cannot scope to that client,
give the app path. If the read fails, report it and stop. An unscoped call uses HQ.

Use `listCampaigns` to verify the connection. Zero campaigns is a successful read on an empty
trial. Before writing, confirm there is a resolved GTM Brain using `query` (status) if needed.
If there is no brain yet, guide the person to `/gtmb-start` and resume after setup.
When a brain is resolved, call `mark_tool` with tool `Woodpecker`, status
`ok` and the campaign count reported by the successful read. On failure, record `fail` with
the error after removing any secrets and give the recovery step. Wait for a successful read
before writing to Woodpecker.

Explain the order once: mailbox, prospects, then campaign. For a draft-only request, skip
unrelated setup.

## 2. Verify a sender

Read `listMailboxes` with `SMTP_AVAILABLE_FOR_CAMPAIGN`. Propose the only eligible mailbox,
or ask which to use if there are several and the person has not chosen one. With one
eligible mailbox, carry it into the draft plan for approval.

If no sender is available, give **Settings > Accounts > Add Email Account**. They can connect
their own mailbox or buy a domain and mailbox in Woodpecker. Have them review authentication,
sending limits and **Warm-up** while they prepare their draft.

If the person has supplied an app panel URL for the intended account, preserve its host
and account selector. Use `#settings/accounts/email/add` for Add Email Account,
`#settings/accounts/email/{smtpMailboxId}/warm-up` for Warm-up, `#prospects` for Prospects,
`#prospects-import` for CSV import and `#lead-finder` for Lead Finder. For the editor use
`#campaigns/{campaignId}/edit` with the verified campaign ID. Give the menu path alongside
each shortcut. Use menu paths when the account selector is unknown.

Ask the person to say when the mailbox is connected, then read the eligible list again.
If it is still empty, give the observed status and the app path to check the connection.
Move to prospects once a sender is available or the person explicitly chooses to prepare
the draft without one. Use the connected SMTP mailbox ID for the Warm-up shortcut if requested.

## 3. Prepare the prospect list

The person can attach or paste the list, give its file path, or use **Prospects** in
Woodpecker to import a CSV or use **Lead Finder**. Give the relevant shortcut. Trials
include Lead Finder credits. Searches and enrichment may use them, so check the balance
in the app.

Match rows on email. Map supplied fields only, including country, state and snippets.
For example, CSV `snippet_1` maps to the MCP field `snippet1` and email token `{{SNIPPET_1}}`.
Flag missing emails, duplicate rows and ambiguous mappings. Show the list and count and
check exact email matches in the intended account with
`searchProspects` before proposing an import. Page through matches as needed. Distinguish
new rows from existing records and conflicts, then ask before importing. Add approved new records with `addProspectsToDatabase` and verify
with `searchProspects`. Preserve existing records and report conflicts.

For existing or app-imported prospects, use the exact list the person identifies. If
membership cannot be verified, ask for a file or have the person select the list under
**Manage prospects** in the draft. Never use the entire database as the intended list.

Move to campaign planning once the exact prospect list is verified or the person chooses
to leave the draft empty or enroll in the app later. When you report a successful import,
ask about sequence length next if it is still unknown.

## 4. Plan the campaign

1. **Sequence length.** If the person has not chosen a length or supplied the full copy,
   ask how many emails they want. Suggest two to four, with two for a simple start.
2. **Copy.** Once the length is settled, ask “Do you already have the email copy, or would
   you like me to draft it?” If they have copy, wait for it and preserve the wording unless
   they ask for edits. If they ask you to draft, load Target customers (`load_context`,
   `mode: add`, slug `icp`) and read `document` `strategy`, `icp` and `voice` for any details
   still needed. Reuse the stated audience and offer. Ask only for a missing fact needed to
   write the emails. Treat `[not filled]` as missing guidance. Use supported claims and label hypotheses. Say which brain documents
   informed the draft. For copy you write, give the opener a subject and leave the follow-up
   subject blank if it should be a reply in the same thread.
3. **Personalization.** Before proposing the draft, compare the tokens in every subject and
   body with the matching fields for the verified prospect list. For a required token with
   no fallback, report the missing field, affected email step and number of affected prospects.
   Quote the affected sentence and offer a ready-to-use rewrite, or ask for the correct field
   values. Explain that Woodpecker holds the affected message when a required value is missing.
   Apply an approved rewrite to the plan. If existing prospect data needs changing, guide the
   person to edit it in Woodpecker, then recheck. If there is no verified list yet, flag the
   fields to check in Preview once prospects are enrolled.
4. **Settings and approval.** Once the steps and copy are ready to review, propose the
   defaults below. Ask the person to approve the plan or tell you what to change.

Show one plan for approval with the name, sender, exact list and count if enrolling,
steps, delays, sending window, time zone and daily enrollment per mailbox. For a small first
batch, suggest weekdays 09:00-17:00, three days between steps and three new prospects per
mailbox per day. Adjust for sender readiness and audience. Daily enrollment counts new
prospects. The mailbox limit also covers follow-ups. For an audience in one zone, use a
campaign time zone. For a mixed audience, have the person detect and review prospect zones
in the app, then enable **Use prospect's timezones**. The campaign zone is the fallback.
The person can also create a draft in **Campaigns > Add campaign** and share its link.
Reuse that draft after verifying it in the intended account.

## 5. Save and verify the draft on a yes

Wait for explicit approval of the draft plan before creating a campaign, changing an
existing draft, or enrolling prospects. A CSV import approval covers that import.

For a new draft, use `createEmailCampaign` with the approved first email and SMTP ID.
Omit `emailAccountIds` if no sender was selected. For any campaign, use
`retrieveCampaignDetails` and require `DRAFT` before any follow-up, edit or enrollment.
If the campaign you just created is RUNNING, call `pauseCampaign` at once and report it.
For any other unexpected status, stop and give the app handoff.

Append later emails with `addEmailStep`. Set `followupAfter` when creating the step that
precedes the wait. Apply the approved campaign settings and delivery windows using the live
tool inputs. `updateCampaignSettings` replaces the sender list when that field is supplied,
so preserve the approved IDs. Use `retrieveCampaignDetails` to verify DRAFT, copy, step order,
delays, senders, delivery windows, time zone and daily enrollment. If the readback differs from the approved plan, report the difference and hold enrollment
until the settings are corrected and verified or the person approves the revised plan.
If a write returns an uncertain result, read it back before retrying. Find a draft whose
creation timed out via `listCampaigns` before attempting a new create. Give the app
handoff for a known unsupported request.

Enroll only the exact approved list in the identified campaign, and only after rechecking
DRAFT immediately before enrollment. Approval can come with the draft plan when it explicitly names both. Use
`addProspectsToCampaign` with the verified email addresses to preserve existing data.
Confirm membership with `listProspectsInCampaign`, including on a duplicate response.
Report verified count and exceptions.

## 6. Hand off the test and keep the result

Give the draft URL if returned, or use `buildCampaignUrl`. Summarize status, sender,
step count and verified prospect count. Give the next action if a sender or prospects
are missing. Otherwise offer the editor link and **Summary > Preview**. Check the sender,
schedule, unsubscribes and a real prospect's snippet values. A missing required snippet
without a fallback holds the message. **Send test campaign** delivers the sequence to an
address they control without waiting for the follow-up delays. Review the test and sender
readiness. For further detail, see the [review checklist](references/method.md#review-before-start).
This skill never calls `runCampaign`. The person clicks **Start** when ready.

After verifying the draft and preparing the test handoff, keep one short outcome note through
`remember` in Target customers. Include the campaign name, persona, step count, sender if
assigned and date. Use `tools: ["Woodpecker"]` and `sources` as `woodpecker:<campaign id returned>`.
Omit `people` and `companies` from this call. If the note needs housekeeping, give the test
handoff without a filing question. Then call `check_tools`.
Offer "How are my running campaigns doing this week?" once setup is complete.

## Boundaries

Never sends email, starts or resumes a campaign, deletes anything, overwrites existing prospect
data, or writes to the CRM. Import only with approval. Enroll only the approved list in a
verified DRAFT. Keep prospect lists, email copy and replies in Woodpecker. Keep the setup
note in Target customers.
