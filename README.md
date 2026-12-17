# GTM Brain

**Did anyone reach Nolan, and who’s calling him back?**

Casey Reed reached Nolan after three introductions went out. Nolan asked for a callback on Friday at 10 in Vienna. **Casey owns the call. Jo Chen owns the deal.** Nobody has verified the feedback or closed the CRM task.

Casey recorded the conversation in **Operating Day**. Jo can open Nolan’s brief in Codex, read Casey’s exact words and follow the link to the evidence. Both people see one callback even if the save confirmation gets lost.

[![Casey logs an attempt and a conversation, retries a lost confirmation and finds one Friday callback.](docs/multiplayer/recordings/handoff.gif)](docs/multiplayer/product.md#hand-off-a-call)

[Read the walkthrough](docs/multiplayer/product.md) · [Watch a failed campaign investigation](docs/multiplayer/product.md#review-a-campaign)

## Try it

### Work alone with the plugin on main

Give Codex a folder for the people, evidence and rules behind your work. The standalone plugin needs the Codex desktop app, Git and Node 22.16+ or 24+. Send this in a fresh Codex chat.

```text
Read https://github.com/gtm-week/gtm-brain/blob/main/INSTALL.md and follow it exactly. Read nothing else in that repository.
```

Start a new chat in an empty folder and send `/gtmb-start`. Ask “What is waiting on me?” or “Open the dashboard.” You choose which tools to connect. Your files stay editable in that folder. There is no team service to run.

For a writing task, use `/gtmb-voice` to draft a tone of voice guide from examples you choose. Review it before saving.

[Setup and troubleshooting](docs/SETUP.md) · [Guide](docs/GUIDE.md) · [Your first conversation](docs/ONBOARDING.md) · [Skills](docs/SKILLS.md)

### Try the team workflow on this review branch

Use a fresh checkout on a private development machine with Node 24, npm, Git, Bash, PostgreSQL 18 tools, OpenSSL and Chrome or Chromium. [Check prerequisites and ports](docs/multiplayer/demo.md). From the repository root run

```sh
npm run demo --prefix apps/multiplayer
```

The launcher creates two fictional companies and prints the commands for Casey’s browser and Jo’s plugin. The team service and background jobs run locally. No paid account, provider key or Codex sign-in is needed. The walkthrough uses sample connections. Customer sends and CRM writes are disabled.

- **Sales rep.** [Log the call and follow a failure](docs/multiplayer/product.md). [Prepare a meeting and draft a proposal](docs/multiplayer/meeting.md).
- **GTM engineer.** [Preview a rule, publish it and check the first run](docs/multiplayer/README.md#change-the-score).
- **Service operator.** [Run the tests and recover the sandbox](apps/multiplayer/README.md). [See the limits before considering a rollout](docs/multiplayer/checks.md).

## Reference

[Workflows](docs/WORKFLOWS.md) · [Base documents](docs/DOCUMENTS.md) · [Custom skills](docs/USER-SKILLS.md) · [Files and evidence](docs/HOW-IT-WORKS.md) · [Commands](docs/COMMANDS.md) · [Team architecture](docs/multiplayer/architecture.md) · [Contributing](.github/CONTRIBUTING.md)

[MIT](LICENSE). See the [third-party notices](plugins/gtm-brain/scripts/gtm-brain-render/ui/THIRD-PARTY-NOTICES.md), [font license](plugins/gtm-brain/scripts/gtm-brain-render/ui/FONT-LICENSE.md) and [shadcn license](plugins/gtm-brain/scripts/gtm-brain-render/ui/SHADCN-LICENSE.md).
