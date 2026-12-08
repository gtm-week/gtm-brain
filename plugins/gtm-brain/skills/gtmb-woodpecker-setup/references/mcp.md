# Woodpecker hosted MCP and app handoff

## Connect the hosted MCP

If needed, direct the person to [Woodpecker trial signup](https://woodpecker.co/). Sign-in
and authorization are theirs. The hosted MCP uses browser authorization.

- **Codex desktop.** Open **Settings > Plugins**. If Woodpecker is absent, click **Add**
  and choose **MCP server** from the dropdown. Name it `woodpecker`, choose **Streamable HTTP**,
  enter `https://api.woodpecker.co/mcp/v1`, and save. Restart if prompted. Open **MCPs**,
  select **Authenticate** for Woodpecker, sign in to the intended account, and click **Allow**.
  After clicking **Allow**, open a new chat in the same GTM Brain project. Type `$`, select
  **GTM Brain: Set up Woodpecker**, and send. Give this step with the sign-in instructions.
- **Codex CLI.** Check `codex mcp list`. On the person's yes, register a missing server
  using the host's normal approval for config writes:

  ```
  codex mcp add woodpecker --url https://api.woodpecker.co/mcp/v1
  ```

  If authorization does not open, the person runs `codex mcp login woodpecker`.
- **Claude Code.** On the person's yes, register it with
  `claude mcp add --transport http woodpecker https://api.woodpecker.co/mcp/v1`, then
  have the person select Woodpecker in `/mcp` and authorize.

- **Antigravity.** With approval, register the server with
  `agy mcp add --type http woodpecker https://api.woodpecker.co/mcp/v1`. The person signs in
  under **MCP Servers > Authenticate** and opens a new chat.

In Codex desktop, if the tools are still missing in the new chat, check the Woodpecker
entry in **Settings > Plugins > MCPs**. In the CLI, use `/mcp` to check connection status and
start a new session if the tools are still missing after authorization. For a different
account, disconnect the existing Woodpecker OAuth session and have the person sign in
to the intended account.

[Woodpecker connection guide for ChatGPT and Codex](https://developers.woodpecker.co/docs/mcp/connect-openai/)

## App links

Give the menu path alongside a direct link so the person can still find the screen if the
link changes. Prefer the link Woodpecker returns for the draft, or use `buildCampaignUrl`.
Use an account-specific shortcut only once the person or Woodpecker has supplied its
account context. The campaign link returned by MCP does not supply the `u` selector for
the app panel. Do not copy a selector or campaign ID from another account.

These fragments were supplied for Woodpecker's app panel. Use a confirmed link for the
current account as the base, preserving its host and account selector. For an editor or
statistics link, use the current campaign's verified ID. For Warm-up, use the SMTP mailbox ID
returned by `listMailboxes` for the intended sender. The demo link matched that SMTP ID.
**Summary** is a tab inside the campaign editor. Link to the editor and name the tab.

| Screen | App panel fragment | Menu path |
| --- | --- | --- |
| Campaigns list | `#campaigns` | **Campaigns** |
| Campaign editor | `#campaigns/{campaignId}/edit` | **Campaigns > campaign > Edit**. Select **Summary** for preview and review. |
| Campaign statistics | `#campaigns/{campaignId}/stats` | **Campaigns > campaign > Statistics** |
| Prospect database | `#prospects` | **Prospects** |
| CSV import | `#prospects-import` | **Prospects > Add prospects > Import from CSV** |
| Lead Finder | `#lead-finder` | **Lead Finder** |
| Add a mailbox | `#settings/accounts/email/add` | **Settings > Accounts > Add Email Account** |
| Mailbox Warm-up | `#settings/accounts/email/{smtpMailboxId}/warm-up` | **Settings > Accounts > mailbox > Warm-up** |

## Where to go for unsupported actions

Use the live tool descriptions if the server now explicitly exposes the requested operation.
Otherwise give the relevant app path without probing undocumented payloads or repeating a
failed write. When the request is entirely an app action, give the path before asking to connect.

| Request | What to tell the person |
| --- | --- |
| Add an IF condition or YES/NO paths | In **Sequence**, use **+ > Add condition** after the relevant step and configure both paths. For an open-based condition, turn on open tracking on the preceding email. Offer to prepare the linear steps before the branch, then hand off. |
| Multichannel sequence with manual tasks, phone or SMS | Use **Sequence > +** and select the task type. The hosted MCP has no create or add tools for those steps. The public campaign API also documents read limitations for campaigns with manual tasks and IF conditions. |
| Connect or buy mailboxes or domains, change a connected mailbox's daily sending limit, or manage warm-up | Use **Settings > Accounts** and the mailbox's settings or **Warm-up** tab. Codex can list eligible senders and assign one to a draft. Campaign daily enrollment counts new prospects per mailbox. The mailbox sending limit also covers follow-ups. |
| Change an existing follow-up delay | Edit the wait in **Sequence**. Codex can set the delay on the preceding step at creation and update delivery windows later. |
| Count only working days, change catch-all handling, or switch to prospect-timezone mode | Use the campaign's **Settings** tab. Codex can set the campaign's default timezone and daily enrollment. |
| Customize one email for one prospect or configure same-domain auto-pause | Use **Preview** in the new editor for per-prospect copy. Use the campaign's **Settings** for same-domain auto-pause. The hosted MCP changes shared email versions and has no same-domain auto-pause setting. |
| Detect prospect timezones | Use **Detect timezone** in **Prospects**. |
| Import a CSV or use Lead Finder from the app | Use **Prospects** to prepare a list or **Manage prospects** on a draft. The setup skill can import approved records and snippets to the prospect database, then enroll the approved list after verifying DRAFT. Campaign-side prospect writes can trigger configured outreach on other statuses. |
| Send a test campaign | Open the draft and click **Send test campaign**. Use an address the person controls. |

If the person says "multichannel" without naming the steps, ask which channels or tasks they
mean. The hosted MCP exposes specific LinkedIn actions (profile visits, connection requests,
direct messages and InMail). A linear email and LinkedIn mix is documented in the public API.
Check the live tool requirements for the requested actions and LinkedIn account before
offering a draft. This setup skill's verified draft flow is email-only. Branches and manual
tasks go to **Sequence**.

## Verified on a new standalone trial

On December 1, 2026, the hosted MCP in Codex could:

- List campaigns, prospects and campaign-eligible SMTP mailboxes on an empty trial.
- Create an email campaign as DRAFT without any mailbox ID, add a follow-up, and read
  back both steps. An omitted follow-up subject came back as null in campaign details and
  as a reply subject in campaign statistics. The campaign link came from Woodpecker.
- Set a delay when creating the preceding step. The three-day delay on the opener remained
  intact after adding the follow-up. Use campaign details for the configured delay.
- Edit a draft opener's subject and update campaign-level daily enrollment with an empty
  sender list. Daily enrollment is the number of new prospects per mailbox. A mailbox's
  daily sending limit is a separate setting that includes follow-ups.
- Import a synthetic prospect and read back its custom snippet. Assign an already connected
  SMTP mailbox to a draft and verify the sender and DRAFT status.
- Read a draft's campaign statistics. An unsent draft returns zero activity.

With the same draft and step, updating the delivery window alone succeeded. Supplying
`followup_after` with that delivery window returned HTTP 400. Change an existing follow-up
delay in **Sequence** in the app. A successful response for one operation does not verify
other fields or other account types.

On December 2, 2026, the hosted MCP had no way to add a condition. The public REST draft
endpoint rejected an IF step after two emails with HTTP 400 `INPUT_DATA_VALIDATION_FAILURE`.
No draft was created. Woodpecker's campaign API documentation lists IF campaigns as unsupported.
MCP saved and read back a prospect's country and custom snippet. After **Detect timezone**
was run in the app, REST v2 read the saved zone. The hosted MCP lookup did not expose that field.

The trial verified a linear email draft. Inbox delivery, a sequence mixing email and LinkedIn,
and hosted Agency client access need separate validation.

## Optional next steps

- **Do not contact** holds excluded email addresses and domains. Show the company
  **Safety** settings as a place to review exclusions. [Do not contact behavior](https://developers.woodpecker.co/docs/blacklist-domains-emails/)
- **Snippet labels** under **Settings > Company settings** can name a field for the data it
  carries. For example, label Snippet 1 **Customer vertical**. [Snippet labels](https://woodpecker.co/help-center/en/articles/5854053-how-to-use-snippet-labels)
- **Interest Level** can classify replies as Interested, Maybe later or Not interested when
  automatic classification is enabled. Show the result in **Inbox** or campaign statistics.
  [Interest Level](https://woodpecker.co/help-center/en/articles/5241983-how-to-use-interest-level)
- **Integrations** can be shown briefly at the end. With the API Keys & Integrations add-on,
  Woodpecker has API keys for REST and the CLI, Slack and custom webhooks, and a built-in
  builder with ready-made **Solutions**, connections in **Apps**, and custom **Automations**
  with triggers, actions and branching. A ready-made example is a Slack notification for
  an interested reply. This setup skill uses OAuth and does not create keys, webhooks or
  automations. [Integrations](https://woodpecker.co/help-center/en/articles/13770766-integrations-in-woodpecker)
  | [Webhooks](https://woodpecker.co/help-center/en/articles/12058784-managing-webhooks-in-woodpecker-app)
  | [CLI](https://developers.woodpecker.co/docs/cli/)

[Available MCP tools](https://developers.woodpecker.co/docs/mcp/available-tools/) |
[Campaign API limitations](https://developers.woodpecker.co/docs/campaigns/) |
[Campaign editor](https://woodpecker.co/help-center/en/articles/15550876-creating-a-campaign-in-woodpecker-new-editor) |
[Time zone detection](https://woodpecker.co/help-center/en/articles/5268903-how-does-detecting-timezones-work) |
[Snippet issues and fallbacks](https://woodpecker.co/help-center/en/articles/5265384-what-does-the-to-check-tab-mean) |
[Reply and same-domain auto-pause](https://woodpecker.co/help-center/en/articles/5265608-what-happens-when-a-prospect-replies-to-my-email) |
[Email accounts](https://woodpecker.co/help-center/en/articles/5234372-managing-your-email-accounts) |
[Warm-up](https://woodpecker.co/help-center/en/articles/5789584-how-to-use-the-warm-up-process-in-woodpecker)
