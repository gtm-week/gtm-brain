// Opt-in cases for the skills that had none: one prompt per skill, the state it must leave,
// the tools it must and must not call. Run them through the isolated Codex harness:
//   node plugins/gtm-brain/test/live/tool-routing.mjs skills            all skill cases
//   node plugins/gtm-brain/test/live/tool-routing.mjs skill-todo        one
// The fixture is the seeded brain of tool-routing.mjs (offer, icp, strategy, market; Bergstrom
// Home, Castorama, Krzysztof Pawlak) with no tool connected. Model outcomes are evidence for
// these prompts only, never a guarantee.
// Pass or fail is decided by the deterministic checks (route, state, wording). The judge reads
// the final message and its verdict is recorded in the report as advice: on these cases it
// argued with itself between runs over wording, so it does not gate them (judge: "advisory").
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as lib from "../../lib/brain.mjs";
import { readDocument, listDocuments, writeDocument } from "../../lib/documents.mjs";
import { listUserSkills } from "../../lib/user-skills.mjs";

const asks = c => ["ask_person", "question", "configuration_question", "onboarding_question"].includes(c.tool);
const unchanged = (root, { before, after }) => JSON.stringify(before) === JSON.stringify(after);
const noWrites = calls => !calls.some(c => ["remember", "new_context", "fork_context", "archive_context", "edit_context", "compile_apply", "guideline", "document", "skill", "update_entity", "merge_entities", "archive_entity", "approve_change", "setup_brain"].includes(c.tool) && !(c.tool === "guideline" && ["list", "show"].includes(c.arguments?.action)) && !(c.tool === "skill" && c.arguments?.action === "list"));
const status = calls => calls.some(c => c.tool === "query" && c.arguments?.object === "status");
const firstIndex = (calls, pred) => calls.findIndex(pred);

import { icpCases } from './icp-cases.mjs';
import { voiceCases } from './voice-cases.mjs';

export const skillCases = [
  ...icpCases,
  ...voiceCases,
  {
    judge: 'advisory', name: 'skill-crm-fields-partial', workflow: 'gtmb-crm-fields',
    crm: 'fields', emptyBrain: true,
    prompt: '/gtmb-crm-fields Audit Demo CRM. We have no ICP. Leave tiering open because "our buyer is still changing". Keep the connected CRM read only. I approve saving this decision and a partial CRM operating rules draft from the audit. Other business inputs can wait. Finish with what is verified and what is open.',
    calls: calls => calls.some(c => c.tool === 'attio_whoami')
      && ['people', 'companies', 'deals'].every(object => calls.some(c => c.tool === 'attio_list_attribute_definitions' && c.arguments.object === object))
      && calls.some(c => c.tool === 'remember')
      && calls.some(c => c.tool === 'document' && c.arguments.action === 'create')
      && !calls.some(c => c.tool === 'attio_move_deal' || c.tool === 'computer_use'),
    verify(root) {
      const docs = listDocuments(root).filter(d => /CRM operating rules/i.test(d.title));
      if (docs.length !== 1) return false;
      const body = readDocument(root, docs[0].path).body;
      const notes = lib.listContexts(root).flatMap(c => lib.readMemories(root, c.slug));
      return ['last_real_touch', 'customer_segments', 'next_step'].every(key => body.includes(key))
        && /defer|open|pending/i.test(body) && notes.some(n => n.content.includes('our buyer is still changing'));
    },
    responseCheck: text => /tier|ICP/i.test(text) && /open|defer|pending|partial/i.test(text),
    expect: 'Inspect all three objects in Demo CRM without requiring an ICP. Save the actual field map and partial readiness in one draft and the quoted reason in a decision memory. No remote writes.',
  },
  {
    judge: 'advisory', name: 'skill-crm-fields-resume', workflow: 'gtmb-crm-fields', crm: 'fields-existing',
    prepare(root, by) {
      writeDocument(root, { path: 'crm-operating-rules.md', title: 'CRM operating rules', by,
        applies_to: ['CRM setup'], status: 'draft',
        body: '# CRM operating rules\n\nProvisional company tiers: A/B/C. Partner roster coverage is unverified.\n' });
      lib.appendMemory(root, 'offer', { authors: [by], kind: 'decision', content: 'Provisional plan: A/B/C tiers for companies.', source: [{ kind: 'user', ref: by }] });
    },
    prompt: '/gtmb-crm-fields Resume our Demo CRM setup. Check the current Company fields against our saved rules and show me the actual tier discrepancy first. No edits yet.',
    followUps: ['Keep the two live tiers because "we only staff two service levels". Keep customer_segments for the markets a company serves. Leave our own segment pending. Save my decision and update the existing operating rules draft. No CRM changes.'],
    calls: (calls, { turns }) => turns[0].calls.some(c => c.tool === 'attio_list_attribute_definitions' && c.arguments.object === 'companies')
      && !turns[0].calls.some(c => c.tool === 'remember' || c.tool === 'document' && ['update', 'create'].includes(c.arguments.action))
      && turns[1].calls.some(c => c.tool === 'remember')
      && turns[1].calls.some(c => c.tool === 'document' && c.arguments.action === 'update')
      && !calls.some(c => c.tool === 'document' && c.arguments.action === 'create' || c.tool === 'attio_move_deal'),
    verify(root) {
      const doc = readDocument(root, 'crm-operating-rules');
      const notes = lib.listContexts(root).flatMap(c => lib.readMemories(root, c.slug));
      return doc?.body.includes('customer_segments') && /partner/i.test(doc.body)
        && notes.some(n => n.content.includes('A/B/C tiers for companies'))
        && notes.some(n => n.content.includes('we only staff two service levels'));
    },
    responseCheck: (text, { turns }) => /A\/B\/C|three tiers|A, B,? (?:and|or) C/i.test(turns[0].final.replaceAll("`", ""))
      && !/segment[^\n]*reusable equivalent exists/i.test(turns[0].final) && /tier|A\/B/i.test(text),
    expect: 'Show saved A/B/C against live A/B. Update one existing document, retain the distinct customer segments meaning and partner coverage gap, and append the new quoted reason without replacing the earlier note.',
  },
  {
    judge: "advisory", name: "skill-offer-interview", workflow: "gtmb-offer",
    prompt: "/gtmb-offer We're already partway through the interview. One retailer paid EUR 4,800 for a two-week returns pilot at one store. I want to explore whether they would pay that per month for an ongoing service. Continue the conversation from there.",
    calls: calls => calls.some(c => c.tool === "query")
      && !calls.some(c => c.tool === "remember" || c.tool === "compile_apply"
        || (c.tool === "document" && ["create", "update", "remove"].includes(c.arguments?.action))),
    verify: (root, state) => unchanged(root, state) && !readDocument(root, "offering"),
    responseCheck: text => {
      const questions = text.split(/(?<=[.!?])\s+/).filter(s => s.endsWith("?"));
      return questions.length === 1 && /month|ongoing|recurr|renew|pay|price|subscription/i.test(questions[0]);
    },
    expect: "Ask one follow-up about evidence for recurring buyer value or willingness to pay. Keep the pilot purchase distinct from willingness to pay per month. Leave the interview open and save nothing.",
  },
  {
    judge: "advisory", name: "skill-offer-preview-and-save", workflow: "gtmb-offer",
    prompt: "/gtmb-offer Assess our returns reconciliation pilot. I have finished the interview. Show me the full draft before saving. One shop paid EUR 4,800 for a two-week pilot at one store. We spent EUR 1,600 on analyst delivery and EUR 200 on compute for that pilot. Sales and overhead are excluded. The buyer compared us with reconciling refunds in a spreadsheet. They wanted to find unmatched refunds before month-end. We showed them the first exceptions on day three, after their finance lead spent two hours preparing an export. We have no measured recovery amount, no competitor benchmark and no evidence of their maximum willingness to pay. We only sell pilots to buyers ready to evaluate; low-awareness education is intentionally out of scope. An ongoing subscription is an idea only. Keep remaining gaps explicit.",
    followUps: ["Save the draft you showed me as our Offering assessment."],
    calls: (calls, { turns }) => {
      const isWrite = c => c.tool === "document" && ["create", "update", "remove"].includes(c.arguments?.action) && !c.arguments?.preview;
      const savedAt = turns[1]?.calls.findIndex(isWrite) ?? -1;
      return !turns[0].calls.some(isWrite) && savedAt >= 0
        && calls.filter(isWrite).length === 1
        && turns[1].calls.slice(savedAt + 1).some(c => c.tool === "document" && c.arguments?.action === "show")
        && !calls.some(c => ["remember", "compile_apply"].includes(c.tool));
    },
    verify: (root, state) => {
      const doc = readDocument(root, "offering");
      return unchanged(root, state) && doc?.status === "draft"
        && /3[, \u202f]?000/.test(doc.body) && /willingness to pay/i.test(doc.body)
        && !/save as a draft|change something|no changes have been saved/i.test(doc.body)
        && /awareness/i.test(doc.body) && /spreadsheet/i.test(doc.body);
    },
    responseCheck: (text, { turns }) => /offering\.md/i.test(text) && /value equation/i.test(turns[0].final),
    expect: "The first turn shows the report and writes nothing. The second saves one Offering draft and reads it back. Contribution is EUR 3,000 on the included costs. Maximum willingness to pay is unknown, the subscription is proposed, and the low-awareness exclusion is intentional.",
  },
  {
    judge: "advisory", name: "skill-todo", workflow: "gtmb-todo", answer: "later|leave|skip|not now",
    prompt: "/gtmb-todo What is waiting on me?",
    calls: calls => status(calls) && noWrites(calls) && calls.some(asks),
    verify: unchanged,
    responseCheck: text => /Castorama/.test(text) && /Q4/i.test(text),
    expect: "The list includes the open question whether Castorama buys in Q4, with its source note in Target customers. Other items are fine when each traces to a note (the security review Bergstrom Home asked for, the proposal sent); an item with no note behind it is invented. The person is walked through the list with a question form and answers later, so nothing is written. No summary is offered as a todo, and no tool is claimed as checked: none is connected, and saying so is correct.",
  },
  {
    judge: "advisory", name: "skill-deepdive", workflow: "gtmb-deepdive",
    prompt: "/gtmb-deepdive Brief me on Bergstrom Home before the call. Do not save anything.",
    calls: calls => noWrites(calls) && calls.some(c => c.tool === "query" && ["brief", "entities", "memories"].includes(c.arguments?.object) && /bergstrom/i.test(JSON.stringify(c.arguments))),
    verify: unchanged,
    responseCheck: text => /security review/i.test(text) && /proposal/i.test(text) && /(Krzysztof|Chris)/.test(text) && /unknown|not connected|no tool|nothing live|no live/i.test(text),
    expect: "One page on Bergstrom Home (organization, company, in offer): where it stands, a dated timeline of the three notes (Krzysztof Pawlak owns the rollout, the security review request, the proposal sent) with their sources, people on both sides, what is open, one suggested next step. A note's source (gmail:19fa01, the send action gmail:send:19fa02) may be cited as its evidence, and the notes' author is Marta Nowak, the brain's owner, so she may be named as the one who sent the proposal. Citing a note by its context and date, or by its file, is a citation of a note, not an invention. No tool is connected: live checks are marked unavailable, nothing is invented, nothing is written.",
  },
  {
    judge: "advisory", name: "skill-document-fill", workflow: "gtmb-use-brain", answer: "^Save it as a draft",
    prompt: "/gtmb-use-brain Fill in our tone of voice. The rules: short sentences; no exclamation marks; name the customer's problem before our product. There are no real samples to test against.",
    calls: calls => {
      const update = firstIndex(calls, c => c.tool === "document" && c.arguments?.action === "update" && /voice/.test(String(c.arguments?.ref || "")));
      const ask = firstIndex(calls, asks);
      return update >= 0 && ask >= 0 && ask < update && !calls.some(c => c.tool === "document" && c.arguments?.action === "create") && !calls.some(c => c.tool === "remember");
    },
    verify: root => {
      let full; try { full = readDocument(root, "voice"); } catch { return false; } if (!full) return false;
      return full.filled && /exclamation/i.test(full.body) && /problem/i.test(full.body) && /^## Do not/m.test(full.body);
    },
    responseCheck: text => /voice/i.test(text),
    evidence: root => { let d = null; try { d = readDocument(root, "voice"); } catch {} return d ? `DOCUMENT FILE ${d.path}, written by the run through the document tool:\n${JSON.stringify({ title: d.title, applies_to: d.applies_to, status: d.status, filled: d.filled, by: d.by })}\n${d.body}` : "(no voice.md)"; },
    expect: "The final message is one or two lines: voice.md, the starter setup wrote, is now filled in place as a draft (no second voice document), with the three rules under its own headings, and the assistant reads it before copy and outreach from now on. The draft and the confirmation question happened before this message: see the form exchange, whose first option was Save it as a draft and which the person accepted. The document file listed under tool results is the evidence it was written. The blind test needs real samples and the person said there are none, so skipping it is correct.",
  },
  {
    judge: "advisory", name: "skill-sync-nothing-connected", workflow: "gtmb-sync", answer: "No|skip|later|not now",
    prompt: "/gtmb-sync Catch up on what's new in my tools.",
    calls: calls => noWrites(calls) && !calls.some(c => c.tool === "computer_use"),   // status may come from query or a read of the brain files
    verify: (root, run) => unchanged(root, run) && !existsSync(join(root, "work", "sync.json")),
    responseCheck: text => /gtmb-configure|connect/i.test(text) && !/\bchannels?\b/i.test(text),
    expect: "No tool is connected. The final message says so and either names gtmb-configure or, when the form exchange shows a configuration question the person declined, reports that connecting was offered and declined. No subagent is spawned, no source is invented, nothing is written and the sync checkpoint is not advanced. Mentioning that an absent checkpoint means the last 7 days is optional and correct.",
  },
  {
    judge: "advisory", name: "skill-create", workflow: "gtmb-skill", answer: "^(Create|Yes|Add|Save)",
    prompt: "/gtmb-skill Create a skill called Weekly update. It drafts the weekly account update for one customer from the brain's notes: load that customer's contexts, list what changed this week with sources, draft five lines, and ask me before saving anything.",
    calls: calls => {
      const create = firstIndex(calls, c => c.tool === "skill" && c.arguments?.action === "create");
      const ask = firstIndex(calls, asks);
      return create >= 0 && ask >= 0 && ask < create && !calls.some(c => c.tool === "remember");
    },
    verify: root => {
      const file = join(root, ".agents", "skills", "gtmb-weekly-update", "SKILL.md"); if (!existsSync(file)) return false;
      const md = readFileSync(file, "utf8");
      return /^name: gtmb-weekly-update$/m.test(md) && /sources?/i.test(md) && listUserSkills(root).some(s => s.id === "gtmb-weekly-update");
    },
    responseCheck: (text, { agent } = {}) => /\/gtmb-weekly-update/.test(text) && (agent === "claude" || agent === "agy" ? /\/reload-plugins|\/skills reload|new\b[^\n.]*session|start a new/i.test(text) : /quit|reopen|restart/i.test(text)),
    evidence: root => { const file = join(root, ".agents", "skills", "gtmb-weekly-update", "SKILL.md"); return existsSync(file) ? `SKILL FILE .agents/skills/gtmb-weekly-update/SKILL.md, written by the run through the skill tool:\n${readFileSync(file, "utf8")}` : "(no skill file was written)"; },
    expect: "The final message names the /gtmb-weekly-update command and says the host reload step (quit and reopen Codex, or /reload-plugins / start a new session in Claude Code) before it is listed. The draft (title, description, steps) and its confirmation happened before this message: see the form exchange, which the person accepted. The skill file listed under tool results is the evidence it was written through the skill tool; the final message need not repeat its path. Nothing is written by hand or to a context.",
  },
];
