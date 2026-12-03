---
name: gtmb-zynt-setup
description: |
  Set up ZYNT from the brain through ZYNT's tools, from any ZYNT connection (its plugin, a
  Claude Code, Antigravity, Claude or ChatGPT connector, or a server added to Codex): the agent fills ZYNT's onboarding from
  the brain's strategy, ICP, market and target companies, puts the brain's companies and people
  on ZYNT lists, asks only what the brain does not say, and keeps one note. Without ZYNT's tools
  in Codex, Claude Code, or Antigravity, it connects ZYNT itself (no plugin) and gives one link to continue. Triggers: "Set up ZYNT for me", "/gtmb-zynt-setup",
  "connect ZYNT", "set up Zynt". Not reading ZYNT's news or signals after setup
  (gtmb-use-zynt), and not market research (gtmb-market-research).
metadata:
  author: GTM Brain, with Wojciech Ozimek and Filip (ZYNT)
allowed-tools: [Bash, Read, WebFetch]
---

# GTM Brain: Set up ZYNT

ZYNT finds the news about the companies you sell to and picks the news that gives you a reason
to talk to them now: signals. Read
[the method](references/method.md) once and follow it. Conduct the conversation and author brain
records in English. Every question follows
[question handling](../gtmb-start/references/questions.md).

## 1. Reuse what the brain knows

Reuse the session's resolved person, company and offering; use `query` (status) only if this
state is missing. Load the Target customers context (`load_context`, `mode: add`, slug `icp`):
ZYNT's setup and its results belong there. Do not create a context for ZYNT or for one account.

Read what ZYNT's onboarding needs, before asking anything:

| ZYNT asks for | Read it from |
| --- | --- |
| What we sell and to whom | `document` `strategy`, then the Our offer context |
| The ideal customer and the segment to start with | `document` `icp`, then the Target customers context |
| Market and competitors | `document` `market`, then the Market context |
| How we write | `document` `voice` |
| Target companies | `query` (entities, kind organization) and Target customers notes |
| Target people | `query` (entities, kind person) and Target customers notes |

A document shown as `[not filled]` is no guidance: read the context instead. Say which brain
files the answers came from.

## 2. Connect ZYNT

ZYNT is set up through its tools, from any ZYNT connection: a ZYNT server in Codex, Claude Code, or Antigravity, a ZYNT
connector in Claude or ChatGPT, or ZYNT's plugin. The tool names decide, not where they came
from. No plugin is needed. The person signs in through the browser, so there is no key. With
ZYNT's tools in this chat, verify access with `list_signals` using limit 1 before step 3.
A successful response, including an empty list, verifies read access to the selected organization.
Record that result with `mark_tool` ZYNT `ok` and continue setup without another login.
If the read fails, record the error with `mark_tool` ZYNT `fail` and keep access unverified.
Use the scoped recovery below for a confirmed scope rejection. Follow the tools' descriptions over this file.

**In Codex, Claude Code, or Antigravity, with no ZYNT tools in this chat**, connect ZYNT for the person; they only approve
access in the browser. Say first: "I'll connect ZYNT. Approve access in the browser window that
opens."

1. Check for `zynt` with `codex mcp list --json` in Codex or `claude mcp list` in Claude Code,
   or `agy mcp list` in Antigravity.
2. If ZYNT is missing, register it with `codex mcp add zynt --url https://app.getzynt.com/mcp` in Codex
   or `claude mcp add --transport http zynt https://app.getzynt.com/mcp` in Claude Code,
   or `agy mcp add --type http zynt https://app.getzynt.com/mcp` in Antigravity.
3. For a new registration or a signed-out server, run
   `codex mcp login zynt --scopes signals:read,user:org:read,signals:write` in Codex.
   In Claude Code, run `claude mcp login zynt` or use `/mcp`.
   In Antigravity, authenticate `zynt` under MCP Servers > Authenticate.
   Ask the person to select the intended organization in the browser and wait for login to finish.
   ZYNT requires the organization permission for reads. Setup also uses write tools.
4. For an existing grant rejected with `403 insufficient_scope`, run `codex mcp logout zynt`
   before the scoped login in Codex. In Claude Code, check authentication in `/mcp`.
   If registration returns `invalid_client_metadata`, check the requested scopes against ZYNT's
   current OAuth metadata and the provider's recovery guidance. Never substitute a remembered
   scope list based on browser sign-in alone. If the explicit scoped command fails, report its
   error and stop repeating it.
5. An existing `o_auth` entry in Codex or Connected status in Claude Code confirms sign-in; in
   Antigravity, look for connected in `check_tools`.
   If the current chat started before authorization, continue in a fresh chat and verify access
   with `list_signals` using limit 1. If discovery or the read fails there, report the error and
   keep access unverified. In Claude Code, `/reload-plugins` can also reload the tools.
   Give one link named "Continue ZYNT setup" and nothing to type:
   `codex://threads/new?path=<encoded absolute brain folder>&prompt=<encoded "Set up ZYNT for me">` in Codex,
   `claude-cli://open?q=<encoded "Set up ZYNT for me">&cwd=<encoded absolute brain folder>` in Claude Code, or
   `antigravity://open?prompt=<encoded "In <absolute brain folder>: Set up ZYNT for me">` in Antigravity.
   Say "Open it, then press Send." Never open the chat yourself; plain steps only when the
   link fails.

Elsewhere:

- **Claude Code**: `claude mcp add --transport http zynt https://app.getzynt.com/mcp`, then
  `/mcp`, pick `zynt` and sign in.
- **Claude or ChatGPT**: add a custom connector with the URL `https://app.getzynt.com/mcp`.
- **No ZYNT account yet**: `https://app.getzynt.com/sign-up` first.
- **A tool says the connection can only read**: tell the person what its message says (sign in
  again).
- **ZYNT says no setup chat is open**: the workspace is set up already. Skip to step 5 for the
  lists, and say a new segment starts with "New scenario" at
  `https://app.getzynt.com/settings/business`.
- **The person pasted a ZYNT key**: do not use it, and do not repeat it. Say the browser sign-in
  replaces it.

Never put a ZYNT key in a header and never use curl: the tools are the only way. Never say "signed in" before `codex mcp list --json` shows it. (On Claude Code, `claude mcp list` shows Connected; on Antigravity, `check_tools` shows connected.) In Codex, Claude Code, or Antigravity, `check_tools` at the end finds
the connection by itself. Elsewhere, after ZYNT's first real read, call `mark_tool` ZYNT `ok`
so the dashboard shows it connected.

## 3. Ask, one question at a time

Ask only what the brain does not say; usually only which segment to start with. One question
pending, the reason in one line, two or three options, the recommended one first. No default,
timeout or empty result is an answer.

## 4. Read the setup, send, then let the person confirm

1. `get_setup` first: it says where the setup stands and the answers it takes now. A setup the
   person started before, or one already past its questions, is not broken: follow its `next`.
2. While its step is `company` or `customers`, send the brain's business facts once with
   `add_setup_context`: what step 1 found in strategy, ICP, market and offer, and the list of
   current customers. Business facts only: never passwords, keys, personal emails, other
   people's phone numbers, deal amounts or copied conversations. Refused: do what its hint says
   and go on without it.
3. `answer_setup` with one of the answers `get_setup` lists and the revision you read, until the
   step is `done`. A setup that moved on meanwhile: read it again and answer the new question.
   ZYNT asks for a phone number: tell the person it calls only if the setup gets stuck.
4. A brain line that is a hypothesis or a `[not filled]` starter is sent as what it is: write
   "hypothesis" in the text, never a confirmed fact. ZYNT turns the files into guesses that the
   person confirms on the summary; there is no separate draft mode.

Never confirm on the person's behalf: show ZYNT's summary in the chat and ask "Looks right, or
what is wrong?". Answer the summary in ZYNT only with the person's yes to that question. The
setup is done only when ZYNT's step is `done`, not at the person's yes to the summary.

## 5. Put the brain's companies and people on ZYNT lists

ZYNT watches the companies and people on its lists. A list holds companies or people, not both,
so make two for the segment: "GTM Brain · <segment> · Companies" and "GTM Brain · <segment> ·
People".

1. From step 1, take the named target companies, each with a website, and the target people,
   each with a LinkedIn URL. Leave out current customers and competitors.
2. Show both lists with their counts and ask whether to put them on ZYNT lists: Yes, add them;
   No, skip.
3. `list_audiences`: reuse a list with the same name; otherwise `create_audience` with
   `subject_type` company or person. Only an admin can make a list, and a team has at most five
   of its own: when it fails, say so and offer a list ZYNT already has.
4. Companies: `add_companies` with the list's `audience_id`, up to 100 a call, each with `name`
   and `website_url`.
5. People: `lookup_person` with each LinkedIn URL, then `add_to_audience` with the list and the id
   it returns. A person ZYNT does not know yet is skipped: say who, by name.
6. Say how many went on each list.

## 6. Keep the result

When ZYNT's step is `done`, keep one note through `remember` in Target customers:
what was set up, the segment, the list names and the date, with `tools: ["ZYNT"]` and `sources`
as `zynt:<the list or workspace id ZYNT returned>`. Not the answers sent. Then call `check_tools`.

Never claim a failed call succeeded. Finish in one to three sentences: ZYNT now reads the news
about the companies on the lists; the news shows at once, and signals, the news that gives a
reason to talk now, can take a while. Then offer what the person can ask now (`gtmb-use-zynt`):

- "Signals for me": the signals and news on every ZYNT list, best first.
- "Which companies on my list had news this week?"
- "Who on my list has a reason to hear from me now?"
- "What does ZYNT know about <company>?"

## Boundaries

Never sends email, invitations or posts, and never changes the CRM. Never invents a company, a
segment or a signal type the brain does not support. Customer details stay in the brain, never in
this skill.
