---
name: gtmb-offer
description: |
  Define or assess a company's offering with Chris Pawlak's interview on what buyers get,
  alternatives, perceived value, delivery effort and pricing. Keep one draft offering assessment.
  Triggers: "/gtmb-offer", "create our offer", "define our offering", "assess our offer and pricing".
  Not a proposal for a single deal, an offer landing page or standalone market desk research.
metadata:
  author: Chris Pawlak
---

# GTM Brain: Define Offering

Adapted from Chris Pawlak's standalone Define Offering skill. Use the
[interview guide](references/method.md) for the questions, the
[report structure](references/report-template.md) when drafting, and the shared
[mentor rules](../gtmb-use-brain/references/mentor-rules.md) for the conversation.
Work in English. Keep the person's own terms and attribute quotes to their sources.

## 1. Find the offering and its evidence

Reuse the session's resolved brain, person and project. Follow
[context routing](../gtmb-use-brain/references/context-routing.md). Use `query` for evidence
in Our offer (`offer`) and for relevant buyer and pricing notes, within the scope the person
set. A document assessment needs no context switch or summary refresh. Leave the loaded
contexts as they are and do not compile notes during the interview or preview.
Pass the resolved brain and project to operations that support them.

List documents with `document` and use `action: show` to read the existing offering assessment
in full, including one kept under a different title or in a folder. If several assessments
could fit, settle the offering and its document with the person. Read relevant filled strategy,
ICP and market documents and any decks, pricing sheets or proposals the person supplied.
Name the sources used. A starter with no answers supplies no evidence. Prior work and a CRM
are optional. If a standalone offering.md is supplied or listed as unused, read it as source
material before the interview. Keep fictional examples out of company evidence.

## 2. Interview from what exists today

Open with what the buyer gets, who buys it, why they choose it and how delivery and price work.
Name what the sources already establish and ask the first missing question in ordinary chat.
With several offerings, map the portfolio briefly and focus on the one that matters now.
For an idea-stage business, label the offer proposed throughout.

Follow the 13 areas in the interview guide in order, skipping what is already answered. Ask
one focused, open question per turn. Accept ranges, skips and uncertainty. Distinguish what
is sold and delivered, what has been tested and what someone would like to try. Keep buyer
reports, observed results and hypotheses attributable. Use supplied dated sources for current
public claims. If a material comparison needs a live check, look it up when requested or
leave it open. Missing competitor evidence cannot
establish a unique selling point. A market map alone cannot establish a chosen position.

## 3. Assess the offer and show the draft

When covered, or when the person wants to stop, synthesize all ten sections of the report
structure. Keep its positioning matrix, two-by-two Value Equation, value stick and pricing
tables. Assess the strength of the evidence for each Value Equation component as Supported,
Partly supported or Unknown. Explain separately whether it helps the buyer. A well-documented
long delay can still lose a sale.

Compare willingness to pay, price and included delivery costs for the same scope, currency,
unit and period. An invoice establishes what was paid. Maximum willingness to pay may still
be unknown. Separate charging units, packages and billing frequency. If improvements emerged,
keep them in Options to validate with their source. Prioritize the gap that could change the
decision. Preserve existing evidence and handwritten sections unless corrected or superseded.

Show the working synthesis in chat, including the draft's opening lines, material change and
most important unknown. Name the destination and say if an approved assessment would become
a draft. Invite corrections and the save decision together, using
[question handling](../gtmb-start/references/questions.md): "Save as a draft" or "Change
something". Put that question after the report, as a separate chat paragraph.
Show the full assessment if requested. An explicit instruction to save this exact
draft supplies the decision. For a preview or a declined save, keep the draft in chat.

## 4. Keep one offering assessment

Use the [document procedure](../gtmb-use-brain/references/documents.md). Only after the
person's save decision, use the resolved `by`, `status: draft` and Markdown body without
frontmatter. Use only the assessment the person saw, with their requested corrections.
Keep its heading and scope through the last report section. Exclude chat-only text such as
the destination, the save question and "nothing has been saved". A preview
does not create a document. On a later turn, list documents again if the destination's state
is uncertain. Choose create or update from that result:

- Existing managed assessment: use `action: update` with its exact `ref` and the complete
  revised body. Retain its title, path and applies_to. On a resumed run, reread the current
  document before updating. If it changed, reconcile the edits before saving.
- New assessment: use `action: create`, `title: Offering`, and `applies_to` such as
  `["positioning", "pricing", "proposals"]`. Omit `folder` for the brain's layout-specific
  default. The writer places offering.md. Do not write into the current working directory.
- Existing standalone Markdown eligible for adoption: show how it will be used. On consent
  to adopt and revise it, create with `file` instead of `body` so its original text is kept,
  then show and update that same document. If it is already adopted on retry, resume at
  update. A source inside a linked project stays there. Use it to draft the brain document
  only if that destination was agreed.

Read the saved assessment back with `action: show`. Link its returned path and name the most
important remaining uncertainty in one to three sentences. If the writer returns an owner
proposal, report it as pending. Report a refused write as such. Never duplicate the assessment
as memories, update the CRM, change prices or send a proposal.
