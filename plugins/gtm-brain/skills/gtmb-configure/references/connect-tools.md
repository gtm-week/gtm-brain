# GTM Brain: Connect my tools

Keep authored brain content in English. Preserve names, source quotes and the exact approval token `APPROVE`.


> For humans: you told setup which tools you use. This checks Codex, Claude Code, or Antigravity can really reach them.
> Each tool has a plugin or MCP connector; installing or connecting it is one step, then you sign in once.
> Your sign-in is yours: it lives in your Codex, Claude Code, or Antigravity setup, never in the brain.

For interactive onboarding questions, read [onboarding questions](../../gtmb-start/references/questions.md) once.
Use structured choices by default and keep async questions alive until answered.

## Routing for every connected service

MCP is the default for all supported operations, including HubSpot and Attio. Discover the
service's callable tools and test the smallest relevant read. Do not substitute Computer Use
because Chrome is signed in or because an MCP result is empty. On failure, diagnose the
connector and report the gap. Only offer a browser step when the operation needs website
context unavailable through MCP, and obtain or reuse approval for that specific step.

## Step 1: check

Call the GTM Brain tool `check_tools` with `brain` = this workspace folder. No shell command.

Show the list as returned: per tool, installed / available not installed / no official plugin /
not available (disabled by the workspace admin). The match is against the live catalog, not a
list kept in the plugin: a plugin that appears in Codex, Claude Code, or Antigravity next week is found by its name. When the
tool says *also matches*, the first match was taken; ask only if the person's tool is plainly
the other one. When a tool says *no official plugin*, that is the catalog as the host cached it (Codex cache, Claude Code plugin list, or Antigravity plugins and mcp_config.json)
(the line "catalog as of" says when); it is not a list of ours.

## Step 1a: suggested before anyone named them

The check ends with *suggested* lines for the floor: email, calendar and the CRM, whichever
the workplace info does not name yet. The CRM line is **HubSpot** unless Attio is the one
installed: the course gives every participant HubSpot, so propose it by name ("the course
gives you HubSpot; shall I connect it?") and let the person correct it ("Attio" or another
name; anything with an official plugin is offered the same way). A line that says *declined
earlier* is a decision already made: never propose that tool again unless they ask for it.
When the person declines in chat ("no CRM yet", "skip HubSpot"), record it at once with
`mark_tool` (`status` = skip, `note` = their words).

Past the floor, which tool fits a need is judgment: follow [which tool fits a need](tool-fit.md).

## Step 1b: plugins installed but not in the tools list

If the check ends with *"installed in Codex but not in admin.md tools: linear, google-calendar"* (or *"installed in Claude Code..."* / *"installed in Antigravity..."*),
offer once: *"You have Linear and Google Calendar connected; add them to the tools list?"* On
yes, propose the `admin.md` change through the `gtmb-configure` workplace-change procedure (the person chooses APPROVE in the `approve_change` form).

An installed plugin this brain has used is on the dashboard already, admin.md or not: it was
read-tested in chat (`mark_tool`), a memory came from it (its `tools` or source), or a memory
mentions it by name (*"used in this brain, on the dashboard, not in admin.md tools: MagicPath
(mentioned in a memory)"*). A plugin named with an everyday word (Sales) never counts by mention.
Offer once to add it to the company profile, the same way. After using a plugin for brain work,
call `mark_tool` so it shows.

## Step 1c: MCP servers added by hand

On Codex, the check reads remote MCP servers from `config.toml`; on Claude Code, it reads configured MCP servers and `claude.ai` connectors from `claude mcp list`; on Antigravity, it inspects `agy plugin list --json`, `agy mcp list`, global and plugin `mcp_config.json`, and OAuth token presence in `mcp_oauth_tokens.json`. One that matches a tool in
`admin.md` counts as installed. One that does not (*"connected as MCP servers, not in admin.md
tools: Zynt"*) is on the dashboard already, as installed and untested, with no APPROVE. Offer once
to add it to the company profile. A server not signed in shows as *"not signed in"*
(or *"installed, not signed in"* for a tool in `admin.md`), with no tools in the chat: give the
`codex mcp login <server>` step on Codex (then a new chat), `claude mcp login <server>` / `/mcp` on Claude Code, or authenticating in Antigravity (MCP Servers > Authenticate, or `agy mcp list`). A tool used outside the host has
no entry and stays listed only.

## Step 2: choose once, install the selected tools

An explicit "connect Gmail and Google Calendar" request authorizes installing those named tools. Do not ask for another yes per tool.
If no selection exists, offer an available structured choice control. For a single-select chat control, offer "Email and calendar", "Email only",
and "Skip both"; then the CRM as its
own question: "HubSpot (the course gives it to you)", "Attio", "Another CRM or none yet".

Ask with the named tools as a numbered list; they may pick several.
Their picks choose what to connect, not account permissions. If the person
picks none or does not answer, do not infer declines. Record an explicit Skip response as a
skip of this question, and clarify scope only when necessary to continue.

Prefer a blocking question tool when available in the current mode. Async questions
can auto-collapse to "Answer question" after 30 seconds even while the agent waits;
Follow the shared question handling
reference, and accept a short chat answer if the person reports a collapsed panel.

For Codex `request_user_input_async`, `{"accepted":true}` only acknowledges the question (on Claude Code `AskUserQuestion` blocks until answered; on Antigravity `ask_question` blocks until answered).
Keep the turn alive: pause dependent work and call an interruptible wait such as
`clock.sleep` with `duration_ms: 30000`, repeating until the submitted answer arrives
as a user message. Do not send a final response, even an empty one; turn completion
clears the selector. Defaults and expired waits are not consent. Honor cancellation.
A blocking question tool waits inside its call instead. Only a plain text question
without a widget should end the turn to await the reply. Put explanations before the
widget and keep one question pending. Apply this to both single-select and multi-select.

During onboarding, save the submitted choices before installing, using [continuation](../../gtmb-start/references/continuation.md). If tools become available in this chat, test them and proceed. Only a confirmed activation blocker calls for a new chat.

Run each selected missing tool's install as a separate command:

```
# Codex (id can be an app-... one)
codex plugin add <id>@<marketplace>
# Claude Code
claude plugin install <id>@<marketplace>
# Antigravity (MCP server or plugin)
agy mcp add --type http <name> <url>
agy plugin install <path-or-url>
```

exactly as the tool's *install:* line says.

This may need permission (network); let the host ask. Then tell the person: *"Sign in to HubSpot
when prompted; that happens in the app on first use."* (or run `claude mcp login <name>` / `/mcp` on Claude Code, or authenticate in Antigravity under MCP Servers > Authenticate). Do not try to sign in yourself.

For "no official plugin" tools: say the tool will work by export or paste, and check that the
relevant context's rule says so (`Granola: export the transcript and drop it in`).

## Step 3: read test, per installed tool

The host lists a chat's tools when the chat starts. If a tool was connected in this chat and its
tools are not here, say so and ask the person to open a new chat (or run `/reload-plugins` in Claude Code, or start a new session in Antigravity) and run the read test there.
Never use the tool's website instead.

Call the plugin's smallest read operation yourself and report what came back in one line:

| Tool | Read test |
|---|---|
| hubspot, attio, salesforce | list 1 deal or company: "read 1 of 57 deals" |
| gmail | list the 3 most recent message subjects (no bodies) |
| google-calendar | the next 3 events, titles only |
| granola, notion, slack, linear | list 1 recent item, title only |
| stripe, posthog | one summary number (active subscriptions, events today) |

Then record it:

Call `mark_tool` with `tool` (hubspot), `status` (ok or fail) and `note` ("57 deals, 342 companies",
"not signed in"). GTM Brain does not see calls to other connectors, so the same holds in real work:
the first time a tool shown as installed, untested (○) returns data in any chat, call `mark_tool`
with `status` ok once.

Never `remember` the read test results; they are not company knowledge. Never store what you
read. If a read fails because the person is not signed in, explain the one sign-in action they need. During onboarding, keep its flag pending and follow [continuation](../../gtmb-start/references/continuation.md). Continue independent steps or offer an explicit skip; one unavailable connection does not end onboarding.

## Approved browser access when a Chrome session is needed

For an explicitly requested browser test or an approved step that needs signed-in website
context, follow [Chrome session access](chrome-session.md). Prefer MCP for supported
operations. A failed or empty MCP read never automatically triggers Computer Use. Reuse an
already approved browser step without asking again. Report Chrome access separately from MCP
health; never mark a connector working merely because its website opens.

## Step 4: report

The status line from the tool, e.g. `attio ●  gmail ●  granola ✕`, and what to do about each ✕.
This line is also shown at the start of every session.

## Hard rules

- Install only tools explicitly requested or submitted in a selection. Unchecked tools
  named in the submitted skip list are declined; an unsent checklist is not an answer.
- The selection does not grant host permissions or account access. Use native approval
  prompts for commands that require them, and let the person complete account sign-in.
  Never change security settings or automatically accept trust or sign-in dialogs.
- Never remove or disable plugins.
- Read-only. The read test never writes to a tool.
- Credentials are personal; `work/tools.json` is local and ignored by git. A teammate runs
  `connect` in their own session.
