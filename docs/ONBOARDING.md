# Getting started with GTM Brain

This page takes you from nothing installed to working with GTM Brain. You do three things:
paste one prompt, create a project, send one message. Codex does the rest and asks you
when it needs a decision. No terminal, no forms to fill in.

## What you get

GTM Brain gives your team a **company brain**: a folder on your computer where Codex keeps
what it knows about your business. It holds contexts of work (Our company, Strategy, Market,
Target customers, Our offer, plus your personal context), the notes in each, and your
company's workplace info: who you are, who is on the team, which tools you use.

Everything is plain text on your machine. Nothing is hosted. Deals and contacts stay in
your CRM; the brain remembers what happened and what you decided. Codex learns your
business from what it can see and from your corrections, not from a questionnaire.

## Before you start

Three things only you can do:

1. **Install the Codex desktop app and sign in.** GTM Brain runs inside it.
2. **Have access to GTM Brain.** It is shared privately through GitHub. The person who invited
   you gives your GitHub account access; without it the installation cannot download.
3. **Know your work logins**: email, calendar and CRM. You sign in to them yourself during
   setup. Sign-ins stay on your machine; the brain never holds a password.

## The path at a glance

| Step | You do | Codex does |
|---|---|---|
| 1. Install | Paste one prompt in any Codex chat | Checks the computer, installs GTM Brain |
| 2. Project | Create an empty folder called GTM Brain, open a new chat in it | Nothing yet |
| 3. Set up | Send "Set up GTM Brain here" | Creates the brain, learns your business, connects your tools, opens the dashboard |
| 4. Make it yours | Answer three short questions, or click Later | Shows what the brain keeps (the schema) and its rules, then offers to fill the base documents |
| After | Work in plain language | Remembers, recalls, keeps summaries up to date |

## Step 1: install GTM Brain

Open the Codex app, start a chat in any folder, and paste:

> Read https://github.com/gtm-week/gtm-brain/blob/main/INSTALL.md and follow it
> exactly. Read nothing else in that repository.

What happens:

- Codex checks this computer has everything it needs and installs what is missing.
- It installs GTM Brain.
- It finishes by telling you the next step. It does not create your project for you.

Whenever the app shows a permission prompt, read the action it names and click Approve.
You never need to type a yes in the chat.

## Step 2: create your project

In the Codex app, create a new project: an **empty folder**, wherever you keep your work,
called **GTM Brain**. The app shows the folder name as the project name. Then open a
**new chat** in that project.

The folder must be empty. GTM Brain never takes over a folder that already has files in it.

## Step 3: send "Set up GTM Brain here"

In that new chat, send **Set up GTM Brain here**. Typing `/gtmb-start` does the same. From
here Codex drives and you correct. It asks one question at a time, usually as choices you
click, with room to type a correction.

The dashboard opens next to the chat, with a card showing these six steps and where you are:

1. **Who you are.** Codex asks for the few things it cannot know: your company, what you
   sell and to whom, your name and work email, your teammates, the tools you use (CRM first).
   Then it creates the brain in your folder.
2. **Company profile.** It researches your website and what is already on the machine, and
   drafts your workplace info. You correct what is wrong, then choose **APPROVE** in the form Codex shows.
   Nothing about your company is saved as fact without that choice from you. Just before the
   draft it asks once where big files go (recordings, anything over 25 MB): Google Drive,
   shared with the team, or this computer only. Git never keeps them; the brain keeps a link.
3. **Tools.** It proposes connecting your work email, calendar and CRM first (HubSpot, or
   Attio if that is yours), then the other tools it noticed. You choose; you sign in when
   asked. Each connection gets one read test so you know it works.
4. **What is going on.** It reads the connected tools for a picture of your actual work:
   customers, deals in motion, recent conversations. It files the first notes with their
   sources and plays the picture back for you to correct.
5. **Running for you.** It recommends a daily sync so the brain stays fresh, and proposes
   one or two other useful things drawn from what it saw. Each is set up only on your yes.
6. **Your projects.** It asks which of your existing Codex projects GTM Brain should follow.
   Choose the ones whose future work should feed the brain, or skip. Your existing files
   and conversations stay where they are.

It closes with a short summary: what connected, what it learned and what is now running.

### Then: schema, rules, documents

Before you start working, Codex takes you through the three things that shape everything it
saves later. Each is one form with the recommended choice first, and **Later** is always a
choice, so you can pass each in one click. An answer is remembered: if you leave and come back,
Codex does not ask it again. If you left before answering, it offers the open ones once more
on your next hello, and not after that.

1. **Schema: what the brain keeps.** Codex shows, in a few lines, what it keeps about each
   person, company and product, and proposes up to three additions, only ones backed by what
   it saw during setup (a renewal date, if your site says annual plans); with nothing to go
   on it proposes none. A proposed field is optional unless you say it must be there. Choose
   **Looks right**, pick an addition, or type your own. `/gtmb-schema` changes it any time.
2. **Rules: how Codex saves.** Codex shows the brain's rules in a few lines (where files go,
   which tool it asks, your own rules) and asks one thing: is there something it should always
   ask before saving, or never save? Choose **The defaults are fine** or type the rule.
   `/gtmb-rules` changes them any time.
3. **Base documents.** Rules and schema come first; these are next. Codex asks which of the
   five starters to fill now: tone of voice, ICP, strategy, design system, market. Choose some,
   all, or Later.

If you are not the brain's owner, Codex does not ask these three: it tells you in one line
that the schema, the rules and the base documents are the owner's to change, and that a change
you ask for goes to them as a proposal. Your answers are your own: the owner is still asked.

Then it gives you one first thing to do, as a sentence you can send, and says where to find
the ready-made workflows in the dashboard.

### Good to know during setup

- **Pause any time.** Say "stop". When you come back, a simple "hi" in the project is
  enough; Codex knows where it left off and carries on. You do not repeat your answers.
- **Skip anything.** Declining one tool or one suggestion skips that item only. Setup
  continues.
- **If Codex asks you to restart the app**, it has saved your progress first and gives you
  a "Resume setup" link. Quit Codex, reopen it, open the link and press Send.
- **Permission prompts** are announced one line ahead, so you know what each click allows:
  installing a tool's connection, opening the dashboard inside Codex, the first write to
  your folder.

## Optional: bring in what your previous assistant knows

If you have been using Claude Code, Cursor, Gemini or another assistant for company work,
it already knows your tools, your people and the deals in motion. Setup offers this at its
close; it also works any time later. In that assistant, paste:

> Read https://github.com/gtm-week/gtm-brain/blob/main/IMPORT.md and follow it
> exactly. Read nothing else in that repository.

It writes one file on your machine for you to review. Nothing is sent anywhere. Then, in
the GTM Brain chat, say **"import from claude"**: every line is played back, you confirm, and
what you confirm is filed with its source. Workplace facts still go through APPROVE.

## Your first week

Just talk to Codex in plain language: "remember this", "what do we know about Acme?",
"where are we with the pilot?". It records new information as it appears, and a topic's
summary is written when you ask about it. When you want a specific workflow:

| You want to | Type |
|---|---|
| Know what to do next | `/gtmb-todo` |
| Pull in what arrived through your tools | `/gtmb-sync` |
| News and signals on your ZYNT lists, and who to contact now: say "signals for me" | `/gtmb-use-zynt` |
| Get a one-page brief before a call | `/gtmb-deepdive` |
| Decide whether to push, fix, stop or measure growth spend | `/gtmb-unit-economics` |
| Assess a market, its segments and competitors against what you can prove today | `/gtmb-market-research` |
| Define who to target: company fit, buying roles and readiness, kept as one draft | `/gtmb-icp` |
| Define what you sell, why buyers choose it and how you price it | `/gtmb-offer` |
| Fill in the strategy the brain starts with (`strategy.md`), in a 10-15 minute conversation | `/gtmb-strategy` |
| Draft a tone of voice: first whose it is (the company's, yours or a team's), then from writing that fits, tested on one fresh email or post; `voice.md` for the company; offered at the end of setup, skippable, run again any time | `/gtmb-voice` |
| Review and classify CRM contacts | `/gtmb-clean-crm` |
| Plan follow-ups for due relationships | `/gtmb-warm-network` |
| Review stalled deals and their next steps | `/gtmb-deal-momentum` |
| Set up CRM fields and operating rules in Attio or HubSpot | `/gtmb-crm-fields` |
| Set up ZYNT from what the brain knows, through ZYNT's plugin: say "Set up ZYNT for me" | `/gtmb-zynt-setup` |
| Connect Freckle and build its first list of target companies and people from the brain | `/gtmb-freckle-setup` |
| Connect Clay and find the target companies and people the brain names | `/gtmb-clay-setup` |
| Connect Woodpecker, prepare a sender and prospects, and save a draft from the brain | `/gtmb-woodpecker-setup` |
| Connect Surfer and brief the first article from what the brain knows | `/gtmb-surfer-setup` |
| Connect HeyReach and get LinkedIn messages written from the brain | `/gtmb-heyreach-setup` |
| Add a PDF, image or deck to the brain | drop it in the chat and say what it belongs to; no command |
| Keep a recording or a file over 25 MB | drop it in the chat; it goes to Google Drive or a folder outside git, and the note keeps the link |
| Change company info, team or tools | `/gtmb-configure` |
| Fill in the voice, ICP, design system or market the brain starts with (`voice.md`, `icp.md`, `design-system.md`, `market.md`) | "fill in our tone of voice" |
| Turn something you do repeatedly into a reusable skill | `/gtmb-skill` |
| Build a website design system from your existing brand (Brian Woloszczak and Peakout's starter) | `/gtmb-design-system` |
| Add a reusable section to that website | `/gtmb-add-section` |
| Build a campaign or event page on it | `/gtmb-build-landing-page` |
| Publish it on Vercel, preview first | `/gtmb-publish-website` |

The **dashboard** is view-only: what needs you, open questions, contexts, notes, sources,
customers and companies. "Chat about this" opens a prepared Codex conversation; press Send
to begin. All decisions and changes happen in the chat, never in the dashboard.

When a newer GTM Brain is out, the dashboard shows it under Admin and the chat mentions it
once. Say **"update GTM Brain"**, then start a new chat.

## Three kinds of skills

Type `/` in Codex and every skill looks the same. They are three kinds. **Shipped with GTM Brain**
(`/gtmb-todo`, `/gtmb-strategy`, ...): they come with the plugin, update with it, and are
not yours to edit. **Yours, in this brain**: made with `/gtmb-skill` or installed from
GitHub; they live in the brain's `.agents/skills`, travel with the brain, and teammates get
them. **Codex's own, on this machine**: made with Codex's `$skill-creator`; they live in
`~/.agents/skills`, are yours alone, and GTM Brain never sees or updates them. Say `list my
skills` to see the three groups; when you ask for a skill inside a brain, Codex makes the
second kind and says so.

## Put the brain on your GitHub

Say **push this brain to my GitHub**. Codex creates a private repository named after your
company, pushes everything, and from then on every note and every save goes there too;
teammates sign in once with `gh auth login`, clone it and open the folder in Codex. It needs
GitHub's `gh` tool signed in (`gh auth login`, then `gh auth setup-git`, once, in a terminal);
if it is not, Codex tells you exactly that and stops.

## Work in your own folders

The brain is one folder; your work does not have to move into it. To connect another folder
(your website, your curriculum), type `/gtmb-project` in Codex. It creates a new project
folder or links one you already have, and asks before capturing any work done there. From
the next chat in that folder, what you do lands in the brain tagged with that project, and
each project keeps its own open contexts, so two projects never mix. The dashboard lists
your projects. The brain folder stays the place for company-wide work. What goes where
(notes, documents, project folders) is in [GUIDE.md](GUIDE.md#files-if-you-ever-look).

On macOS, GTM Brain asks Codex to open the linked folder for you. If it does not appear in
the sidebar, choose **New project** (or **+** beside Projects) and select the folder path
given in the reply: press **Cmd+Shift+G** in the folder picker, paste the path, press
**Return**, then **Open**. In the ChatGPT desktop app, use **Projects > New project** and
add that folder. Then start a new chat in it.

## If something goes wrong

| What you see | What to do |
|---|---|
| Codex cannot read the install page or download GTM Brain | Your GitHub account has no access yet, or this computer is not signed in to GitHub. Ask the person who invited you, then say "sign me in to GitHub and try again". |
| Setup says the folder is not empty, or too broad | Create a fresh empty folder as a new project and send "Set up GTM Brain here" there. |
| A tool will not connect | Skip it and carry on. Later, say "connect my tools" to retry. |
| You closed the chat mid-setup | Open a new chat in the same project and say "hi". Setup resumes. |
| GTM Brain commands are missing after an update | Quit Codex completely, reopen it, start a new chat. |

## Read next

- `GUIDE.md`: the ten-minute guide to daily use. Showing GTM Brain to a room: the
  [workshop demo](GUIDE.md#workshop-demo-the-two-loops), outreach and content in a dozen sentences.
- `COMMANDS.md`: every workflow and what it touches.
- `SETUP.md`: the technical manual, for whoever maintains your installation.
