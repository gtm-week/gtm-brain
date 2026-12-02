// This file plays the plugin from before layout 4 (GTM_BRAIN_TEST_LAYOUT=3: about-us/, config/, brain/ and work/). Layout 4
// (configuration/, entities/, memories/) is covered by layout-four.test.mjs and the files that run on both layouts.
process.env.GTM_BRAIN_TEST_LAYOUT = "3";
// Connecting the dots (new-brain test, 2026-11-12): six plain sentences, each checked for what the brain
// settles itself (a date with one reading, the one project a known person is in) and what it asks, in one
// question (a date with two readings, a new company's website, several projects). Nothing is guessed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
const P = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "gtm-brain-test-home-"));   // never the real brains registry
const lib = await import(`${P}/lib/brain.mjs`);
const dots = await import(`${P}/lib/dots.mjs`);
const schedule = await import(`${P}/lib/schedule.mjs`);

const THU = new Date(2026, 10, 12);   // Thursday 2026-11-12, the day of the test

test("relative dates: one reading is written in, two readings are asked, habits and dated notes are left alone", () => {
  const means = s => dots.relativeDates(s, THU).map(d => [d.word, d.means[0], d.ask]);
  assert.deepEqual(means("Ola will send the deck on Friday."), [["Friday", "Fri 2026-11-13", false]]);
  assert.deepEqual(means("The speaker dinner moved to Thursday."), [["Thursday", "Thu 2026-11-12", true]]);   // today, or a week from today
  assert.deepEqual(dots.relativeDates("The speaker dinner moved to Thursday.", THU)[0].means, ["Thu 2026-11-12", "Thu 2026-11-19"]);   // never last week's
  assert.deepEqual(means("Max will run the demo next Tuesday."), [["next Tuesday", "Tue 2026-11-17", false]]);
  assert.deepEqual(means("Call me next Friday."), [["next Friday", "Fri 2026-11-13", true]]);   // tomorrow, or the week after
  assert.deepEqual(means("We met last Monday and agree tomorrow."), [["last Monday", "Mon 2026-11-09", false], ["tomorrow", "Fri 2026-11-13", false]]);
  assert.deepEqual(means("Ship it next week."), [["next week", "the week of Mon 2026-11-16", false]]);
  assert.deepEqual(means("The team meets on Mondays and every Friday."), []);
  assert.deepEqual(means("Ola will send the deck on Friday (13 November 2026)."), []);
  assert.deepEqual(means("Due Friday 2026-11-13."), []);
});

test("remember: a bare date is held with what it means; a known speaker's note lands in their project; a new company is asked for its website", () => {
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-dots-")); execFileSync("git", ["init", "-q", root]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  const env = { ...process.env, GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NOW: "2026-11-12T09:00:00" };
  const remember = (...a) => spawnSync(process.execPath, [`${P}/scripts/gtm-brain-remember/remember.mjs`, ".", "--by", "ann-lee", "--context", "company", ...a], { cwd: root, env, encoding: "utf8" });
  const event = mkdtempSync(join(tmpdir(), "gtm-brain-dots-event-"));
  execFileSync(process.execPath, [`${P}/skills/gtmb-project/project.mjs`, ".", "--link", event, "--slug", "berlin-event-2026", "--title", "Berlin event"], { cwd: root, env });
  execFileSync(process.execPath, [`${P}/skills/gtmb-project/project.mjs`, ".", "--link", mkdtempSync(join(tmpdir(), "gtm-brain-dots-web-")), "--slug", "website", "--title", "Website"], { cwd: root, env });
  assert.equal(remember("--content", "Florian Weber is our keynote speaker.", "--people", "Florian Weber", "--project", "berlin-event-2026").status, 0);

  // "Thursday" said on a Thursday: two readings, so held and asked; nothing written
  const dinner = remember("--content", "The speaker dinner moved to Thursday.");
  assert.equal(dinner.status, 2);
  assert.match(dinner.stderr, /"Thursday" can be Thu 2026-11-12 or Thu 2026-11-19: ask which/);
  assert.match(dinner.stderr, /Ask one question and wait for the reply\.$/m);
  assert.ok(dinner.stderr.split("\n")[0].length < 420, "a refusal is one or two short lines");
  // the person turned Codex's question box on: the question goes there (new-brain rerun: plain text although it was on)
  writeFileSync(join(process.env.CODEX_HOME, "config.toml"), "[features]\ndefault_mode_request_user_input = true\n");
  assert.match(remember("--content", "The speaker dinner moved to Thursday.").stderr, /in Codex's question box \(request_user_input\)/);
  writeFileSync(join(process.env.CODEX_HOME, "config.toml"), "");
  // "Friday": one reading, so no question, the model writes it in and sends again
  const deck = remember("--content", "Ola Nowak will send the deck on Friday.", "--people", "Ola Nowak");
  assert.equal(deck.status, 2);
  assert.match(deck.stderr, /"Friday" is Fri 2026-11-13 \(or Fri 2026-11-06 if it already happened; take it from the person's words/);
  assert.match(deck.stderr, /write it into the note, no question \(D1\)\. No question needed: fix it and resend\./);
  assert.doesNotMatch(deck.stderr, /Ask one question|ask the person/i, "a refusal the model fixes never tells it to ask");
  assert.equal(remember("--content", "Ola Nowak will send the deck on Friday (2026-11-13).", "--people", "Ola Nowak").status, 0);
  // from an email: counted from the email's date, not today
  assert.match(remember("--content", "Acme will sign next week.", "--source", "gmail:msg-1").stderr, /counted from the source's own date/);

  // "Florian asked for the slides": Florian's notes are all in the Berlin event, so this one is too, said in one line
  const slides = remember("--content", "Florian asked for the slides.", "--people", "Florian");
  assert.equal(slides.status, 0, slides.stderr);
  assert.match(slides.stdout, /took "Florian" as Florian Weber \(rule P2/);
  assert.match(slides.stdout, /tagged project:berlin-event-2026: Florian Weber's notes are all in that project/);
  assert.ok(lib.readMemories(root, "company").at(-1).tags.includes("project:berlin-event-2026"));
  // Codex sends the full name although the person typed "Florian": the brain reads the person's own message
  // in the chat's rollout file and keeps "Florian" taken by P2 (new-brain rerun, 2026-11-12)
  const id = "01a1cf17-1df8-7f92-a5d1-28a9db950b99", d = new Date(), day = join(process.env.CODEX_HOME, "sessions", String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0"));
  mkdirSync(day, { recursive: true });
  writeFileSync(join(day, `rollout-2026-11-12T10-18-48-${id}.jsonl`), [{ type: "session_meta", payload: { cwd: root } }, { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "Florian asked for the slides" }] } }].map(x => JSON.stringify(x)).join("\n") + "\n");
  lib.writeSession(root, { session_id: id, cwd: root, host: "codex" });
  const reworded = remember("--content", "Florian Weber asked for the slides.", "--people", "Florian Weber");
  assert.equal(reworded.status, 0, reworded.stderr);
  assert.deepEqual(lib.readMemories(root, "company").at(-1).entity_mentions.map(x => [x.mention, x.rule]), [["Florian", "P2"]]);
  // the model may not answer a held question for the person: "Thursday" sent back as the 19th with no reply
  const say = text => writeFileSync(join(day, `rollout-2026-11-12T10-18-48-${id}.jsonl`), [{ type: "session_meta", payload: { cwd: root } }, { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } }].map(x => JSON.stringify(x)).join("\n") + "\n");
  say("The speaker dinner moved to Thursday.");
  assert.equal(remember("--content", "The speaker dinner moved to Thursday.").status, 2);
  const guessed = remember("--content", "The speaker dinner moved to Thursday 2026-11-19.");
  assert.equal(guessed.status, 2);
  assert.match(guessed.stderr, /the person has not answered the question yet: ask it once and end the turn, do not resend this before their reply/);
  say("the 19th");
  assert.equal(remember("--content", "The speaker dinner moved to Thursday 2026-11-19.").status, 0);
  // "forget that" withdraws: a supersedes with the opposite claim is held (scenario run, 2026-11-12)
  const dinner19 = lib.readMemories(root, "company").at(-1).id;
  say("Forget the speaker dinner");
  const flipped = remember("--content", "There is no speaker dinner.", "--supersedes", dinner19);
  assert.equal(flipped.status, 2);
  assert.match(flipped.stderr, new RegExp(`asked to forget it: resend with retracts: ${dinner19} \\(not supersedes\\) and content saying what was withdrawn, in their words\\. No question needed: fix it and resend\\.`));
  assert.equal(remember("--content", "Withdrawn: the speaker dinner note (the person said forget it).", "--retracts", dinner19).status, 0);
  // two Florians: Codex may not pick one from the chat so far ("lorian called me", saved as Florian Kim; new-brain, 2026-11-12)
  lib.addName(root, "Florian Kim");
  say("lorian called me about the venue.");
  const pick = remember("--content", "Florian Kim called about the venue.", "--people", "Florian Kim");
  assert.equal(pick.status, 2);
  assert.match(pick.stderr, /the person did not write which Florian: Florian (Weber|Kim) or Florian (Weber|Kim)\. Ask which one\. Ask one question and wait for the reply\./);
  // Codex asked in its own question box before saving: the picked answer counts as the person's words, no second question
  writeFileSync(join(day, `rollout-2026-11-12T10-18-48-${id}.jsonl`), [{ type: "session_meta", payload: { cwd: root } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "lorian sent the agenda." }] } },
    { type: "response_item", payload: { type: "function_call_output", output: JSON.stringify({ answers: { florian_identity: { answers: ["Florian Weber"] } } }) } }].map(x => JSON.stringify(x)).join("\n") + "\n");
  assert.equal(remember("--content", "Florian Weber sent the agenda.", "--people", "Florian Weber").status, 0, "picked in the box: saved at once");
  say("2");   // the person picked Florian Kim in the question box
  assert.equal(remember("--content", "Florian Kim called about the venue.", "--people", "Florian Kim").status, 0);
  say("Florian Kim sent the contract.");
  assert.equal(remember("--content", "Florian Kim sent the contract.", "--people", "Florian Kim").status, 0, "the full name typed: no question");
  writeFileSync(join(day, `rollout-2026-11-12T10-18-48-${id}.jsonl`), "");   // no message to read: as sent
  lib.writeSession(root, { session_id: null, cwd: root });
  // in two projects: asked, not tagged
  assert.equal(remember("--content", "Florian Weber reviews the website copy.", "--people", "Florian Weber", "--project", "website").status, 0);
  const both = remember("--content", "Florian Weber sent his bio.", "--people", "Florian Weber");
  assert.match(both.stdout, /which project is "Florian Weber sent his bio\." about: berlin-event-2026 or website, or none\?/);
  assert.ok(!lib.readMemories(root, "company").at(-1).tags.some(t => t.startsWith("project:")));

  // Codex tagged the project's slug without "project:": it is the project all the same
  assert.equal(remember("--content", "Booth plan drafted.", "--tags", "berlin-event-2026,booth").status, 0);
  assert.deepEqual(lib.readMemories(root, "company").at(-1).tags, ["project:berlin-event-2026", "booth"]);
  // a new company: saved as a company under C1. Its website is no longer asked on a save (benchmark 2026-11-15:
  // the question ended 5 of 14 replies and set off extra reads); it stays a gap on the entity's page.
  const acme = remember("--content", "Acme wants a booth at the Berlin event.", "--companies", "Acme", "--project", "berlin-event-2026");
  assert.equal(acme.status, 0, acme.stderr);
  assert.doesNotMatch(acme.stdout, /website/);
  assert.deepEqual(lib.readMemories(root, "company").at(-1).entity_mentions.map(x => [x.mention, x.rule]), [["Acme", "C1"]]);
  // Codex adds the company first and saves the note second (new-brain rerun, 2026-11-12): still asked, once
  lib.addName(root, "Initech", { kind: "company" });
  assert.doesNotMatch(remember("--content", "Initech wants a booth.", "--companies", "Initech").stdout, /website/);
  assert.doesNotMatch(remember("--content", "Initech confirmed the booth.", "--companies", "Initech").stdout, /website/);   // asked already
  assert.doesNotMatch(remember("--content", "X hired two people.", "--companies", "X").stdout, /website/);   // our own company
  // known with a website: never asked again
  lib.addName(root, "Globex", { kind: "company", references: [{ kind: "website", ref: "https://globex.com" }] });
  assert.doesNotMatch(remember("--content", "Globex renewed.", "--companies", "Globex").stdout, /website/);
});

test("the chat start tells Codex to look for a named file before asking, and to ask once", async () => {
  const where = await import(`${P}/lib/where.mjs`);
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-dots-where-")); execFileSync("git", ["init", "-q", root]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  mkdirSync(join(root, "projects", "berlin-event-2026"), { recursive: true }); writeFileSync(join(root, "projects", "berlin-event-2026", "README.md"), "The Berlin event\n");
  assert.match(where.whereLine(root), /names a file you do not have \("use the new flyer"\), look in the project's folder first, then ask once/);
});

test("after saving, remember hands Codex facts to judge: the open question it may answer and what the brain last said", () => {
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-dots-facts-")); execFileSync("git", ["init", "-q", root]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  const env = { ...process.env, GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NOW: "2026-11-12T09:00:00" };
  const remember = (...a) => spawnSync(process.execPath, [`${P}/scripts/gtm-brain-remember/remember.mjs`, ".", "--by", "ann-lee", "--context", "company", ...a], { cwd: root, env, encoding: "utf8" });
  assert.equal(remember("--content", "We still need to decide the Berlin ticket price.", "--kind", "question").status, 0);
  const q = lib.readMemories(root, "company").at(-1);
  // row 7 of the new-brain test: the answer comes back with the question it closes
  const price = remember("--content", "Berlin tickets will be 99 EUR.");
  assert.equal(price.status, 0, price.stderr);
  assert.match(price.stdout, new RegExp(`open questions this note may answer: "We still need to decide the Berlin ticket price\\." \\(${q.id}, in company\\)\\. If it answers one, remember the answer`));
  assert.doesNotMatch(remember("--content", "Coffee machine is fixed.").stdout, /open questions/);   // nothing in common: nothing said

  // what the brain last said about a person, so Codex can say what changed
  assert.equal(remember("--content", "Florian Weber will send the slides by Friday 2026-11-13.", "--people", "Florian Weber", "--new", "Florian Weber").status, 0);
  const recorded = lib.readMemories(root, "company").at(-1).at.slice(0, 10);
  const moved = remember("--content", "Florian Weber moved the slides to Monday 2026-11-16.", "--people", "Florian Weber");
  assert.ok(moved.stdout.includes(`the brain last said about Florian Weber: "Florian Weber will send the slides by Friday 2026-11-13." (${recorded}). If this note changes one of these, say what changed in one line`), moved.stdout);
});

test("meetings around now with the people in a note are listed; far ones are not", () => {
  const meetings = [
    { id: "m1", title: "Berlin speaker call", scheduled_at: "2026-11-19T10:00:00Z", entities: ["e_1"] },
    { id: "m2", title: "Old kickoff", occurred_at: "2026-08-01T10:00:00Z", entities: ["e_1"] },
    { id: "m3", title: "Someone else", scheduled_at: "2026-11-13T10:00:00Z", entities: ["e_2"] },
  ];
  assert.deepEqual(dots.nearbyMeetings(meetings, ["e_1"], THU).map(m => m.id), ["m1"]);
});


test("chat start: today's date, and each \"next <day>\" with two readings, for any request", () => {
  const d = new Date(2026, 10, 12);   // a Thursday: "can we meet next Saturday?" is 14 or 21 Nov (scenario run, 2026-11-12)
  assert.match(dots.datesLine(d), /^Today is Thursday, 12 November 2026\. .*"next Saturday" \(Sat 14 Nov or Sat 21 Nov\).* ask which before acting on it/);
  assert.equal(dots.datesLine(new Date(2026, 10, 15)), "Today is Sunday, 15 November 2026.");
});

test("chat start: a summary behind for days asks nothing since 0.35.0 (written when asked); the old weekly notice only behind GTM_BRAIN_SCHEDULE_NOTICE", () => {
  const sched = schedule;
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-sched-")); execFileSync("git", ["init", "-q", root]); execFileSync("git", ["-C", root, "config", "commit.gpgsign", "false"]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  lib.appendMemory(root, "icp", { authors: ["ann-lee"], content: "Mid-market SaaS fits best." });
  const later = new Date(Date.now() + 10 * 864e5);
  assert.equal(sched.scheduleNotice(root, later), "", "topic summaries are written on demand: behind is normal");
  process.env.GTM_BRAIN_SCHEDULE_NOTICE = "1";
  assert.equal(sched.scheduleNotice(root, new Date()), "", "behind for minutes: the compile after the save is still coming");
  const said = sched.scheduleNotice(root, later);
  assert.match(said, /^Summaries behind: Our company \(never compiled\), Target customers \(never compiled\); no weekly summary run is set up\. After answering the person.s request, ask this once/);
  assert.match(said, /Compile them now and set up the weekly run \(recommended\).*background-compile\.sh.*Scheduled tasks, new task.*Never create or change a scheduled task yourself/);
  assert.equal(sched.scheduleNotice(root, later), "", "once a week");
  rmSync(join(root, "work", "schedule-notice.json"));
  execFileSync("git", ["-C", root, "commit", "-q", "--allow-empty", "-m", "compile: company (3 memories, by schedule)"]);
  assert.equal(sched.scheduleNotice(root, new Date(Date.now() + 5 * 864e5)), "", "a scheduled run saved something this week");
  assert.equal(sched.scheduleNotice(root, new Date(Date.now() + 20 * 864e5)).includes("the weekly summary run last ran on"), true);
  // Under Claude Code: off by default; when GTM_BRAIN_SCHEDULE_NOTICE=1, emits dual Desktop + OS cron/launchd guidance with no Codex or request_user_input
  delete process.env.GTM_BRAIN_SCHEDULE_NOTICE;
  process.env.GTM_BRAIN_HOST = "claude";
  try {
    assert.equal(sched.scheduleNotice(root, new Date(Date.now() + 30 * 864e5)), "", "default notice is off on Claude too");
    process.env.GTM_BRAIN_SCHEDULE_NOTICE = "1";
    const claudeSaid = sched.scheduleNotice(root, new Date(Date.now() + 30 * 864e5));
    assert.match(claudeSaid, /Claude Desktop.*New scheduled task.*Automatically approve/);
    assert.match(claudeSaid, /\/loop and CronCreate are in-session only/);
    assert.match(claudeSaid, /scheduled-run\.sh/);
    assert.doesNotMatch(claudeSaid, /Codex|request_user_input|\/tmp\/gtm-brain-compile\.log/);
    // Under Antigravity: off by default; when GTM_BRAIN_SCHEDULE_NOTICE=1, emits Desktop Automations + CLI /schedule + OS cron/launchd
    rmSync(join(root, "work", "schedule-notice.json"));
    delete process.env.GTM_BRAIN_SCHEDULE_NOTICE;
    process.env.GTM_BRAIN_HOST = "agy";
    assert.equal(sched.scheduleNotice(root, new Date(Date.now() + 30 * 864e5)), "", "default notice is off on Antigravity too");
    process.env.GTM_BRAIN_SCHEDULE_NOTICE = "1";
    const agySaid = sched.scheduleNotice(root, new Date(Date.now() + 30 * 864e5));
    assert.match(agySaid, /Antigravity Desktop.*Automations -> This computer \(Run in background\)/);
    assert.match(agySaid, /CLI \/schedule/);
    assert.match(agySaid, /scheduled-run\.sh/);
    assert.match(agySaid, /GTM_BRAIN_HOST=agy/);
    assert.doesNotMatch(agySaid, /Codex|request_user_input|\/tmp\/gtm-brain-compile\.log/);
  } finally {
    delete process.env.GTM_BRAIN_SCHEDULE_NOTICE;
    delete process.env.GTM_BRAIN_HOST;
  }
});

test("contexts: a project or a look-alike is never a new context (X1, X3); a summary days behind says out of date", () => {
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-ctx-rules-")); execFileSync("git", ["init", "-q", root]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  const env = { ...process.env, GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_NO_COMPILE: "1" };
  const ctx = (...a) => spawnSync(process.execPath, [`${P}/scripts/gtm-brain-contexts/contexts.mjs`, ".", ...a], { cwd: root, env, encoding: "utf8" });
  mkdirSync(join(root, "projects", "website"), { recursive: true });
  // X1-X3 are Codex's judgment (saving-rules.md): the first call creates nothing and lists what exists to check against
  const first = ctx("--new", "launch-plan", "Launch plan", "rule");
  assert.equal(first.status, 2); assert.match(first.stderr, /^not created yet: check "Launch plan" against what exists\. Contexts: .*Market \(market\).*\. Projects: website\. X1: .* X3: /);
  assert.ok(!existsSync(join(root, "brain", "contexts", "launch-plan")));
  // X1 by name, even with a reason: the project's own slug, or a shorter or longer form of it, is never a context
  mkdirSync(join(root, "projects", "berlin-event-2026"), { recursive: true });
  for (const [slug, title] of [["website", "Website"], ["berlin-event", "Berlin event"], ["website-launch-2026", "Website launch"]]) {
    const r = ctx("--new", slug, title, "rule", "--distinct", "event planning and logistics");
    assert.equal(r.status, 2, slug); assert.match(r.stderr, /^not created: ".+" is the project (website|berlin-event-2026) \(X1: a project is not a context\)/, slug);
    assert.ok(!existsSync(join(root, "brain", "contexts", slug)), slug);
  }
  assert.equal(ctx("--new", "events", "Events", "rule", "--distinct", "every event we run, not one project").status, 0, "a word in a project name alone is not a match");
  assert.equal(ctx("--new", "market-research", "Market research", "rule", "--distinct", "research projects, not the market overview").status, 0);
  assert.ok(existsSync(join(root, "brain", "contexts", "market-research", "context.md")));

  lib.appendMemory(root, "icp", { authors: ["ann-lee"], content: "Mid-market SaaS fits best." });
  const c = () => lib.readContext(root, "icp");
  assert.match(lib.summaryState(c()), /^no summary yet, 1 newer note \(written when asked\)$/);
  assert.match(lib.summaryState(c(), false, Date.now() + 3 * 864e5), /^no summary yet, 1 newer note \(written when asked\)$/, "never updating shortly, however old");
  assert.match(readFileSync(join(root, "README.md"), "utf8"), /## How contexts work[\s\S]*\*\*X1\*\* A project is not a context[\s\S]*\*\*L2\*\* Loading puts/);
});

test("the rulebook every chat starts with sends an instruction for later work to its document, not a note (G1, G2; Artur, 2026-11-13)", () => {
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-g1-"));
  const text = dots.rulebookText(root);
  assert.match(text, /\*\*G1\*\* An instruction about how future work must be done is not a note/);
  assert.match(text, /"Add to design-system\.md: <the line>\?" with Yes, add it and No, just this once/);
  assert.match(text, /\*\*G2\*\* Before producing work of a kind a document covers, read that document/);
  assert.match(text, /\*\*R2\*\* When the person complains about finished work .* then offer G1/s);
  assert.doesNotMatch(text, /[–—―−]/);
});

test("the rulebook: documents only through the document tool, a not filled one is offered, a website already given is not asked (G2, G3, C1; scenario run, 2026-11-13)", () => {
  const text = dots.rulebookText(mkdtempSync(join(tmpdir(), "gtm-brain-g3-")));
  assert.match(text, /\*\*G3\*\* A document is written only through `document`/);
  assert.match(text, /never\s+by editing the file with the shell from a chat/);
  assert.match(text, /Its content is never also saved as a note/);
  assert.match(text, /shown `\[not filled\]`, do the work, then end the reply with one line/);
  assert.match(text, /"How we sound, in three words" stays empty unless the person said the three\s+words/);
  assert.match(text, /Do not ask for its\s+website on a save\. When the person gives it \("Northwind \(northwind\.com\)"\), that is its website/);
});

test("the rulebook: another company's brand rule goes to partner-brands.md, not our design system (G1; Maciej, 2026-11-13)", () => {
  const text = dots.rulebookText(mkdtempSync(join(tmpdir(), "gtm-brain-partner-")));
  assert.match(text, /`design-system\.md` and `voice\.md` are about our own\s+company/);
  assert.match(text, /goes to `partner-brands\.md`, one heading\s+per company: "Add to partner-brands\.md under OpenAI: <the line>\?"/);
  assert.match(text, /keeps `# Partner brands` as the only top heading;\s+each company is a `## <Company>` heading under it/);
  assert.match(text, /A file whose top heading is a company \(an older layout\) is\s+put right in the same update/);
});

test("R2 in the tool: a note moved to another context in one call asks for the RULES.md offer instead of no offers", () => {
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-r2-")); execFileSync("git", ["init", "-q", root]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  const env = { ...process.env, GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NO_WATCH: "1" };
  const rem = (...a) => spawnSync(process.execPath, [`${P}/scripts/gtm-brain-remember/remember.mjs`, ".", "--by", "ann-lee", ...a], { cwd: root, env, encoding: "utf8" });
  assert.equal(rem("--context", "company", "--content", "The sponsor deck is due in December.").status, 0);
  const old = lib.readMemories(root, "company").find(m => m.content === "The sponsor deck is due in December.");
  const batch = join(root, "work", "move.json");
  writeFileSync(batch, JSON.stringify([{ context: "company", content: "Moved to Our offer: the sponsor deck is due in December.", retracts: old.id }, { context: "offer", content: "The sponsor deck is due in December." }]));
  const moved = rem("--batch", batch);
  assert.equal(moved.status, 0, moved.stderr);
  assert.match(moved.stdout, /moved from company to offer: .*RULES\.md under "## Our rules" \(R2\)/);
  assert.doesNotMatch(moved.stdout, /no offers/);
  assert.match(rem("--context", "company", "--content", "Globex wants a booth.").stdout, /^Reply to the person in one line: what was saved, no offers\.$/m, "an ordinary save keeps the one-line reply");
});

test("P4: a surname more than two letters apart is another person, saved at once; a near one still asks", () => {
  const root = mkdtempSync(join(tmpdir(), "gtm-brain-p4-")); execFileSync("git", ["init", "-q", root]);
  execFileSync("bash", [`${P}/scripts/gtm-brain-setup/setup.sh`, "--company", "X", "--one-liner", "y", "--owner", "Ann Lee <ann@b.c>"], { cwd: root, env: { ...process.env, PLUGIN_ROOT: P } });
  const env = { ...process.env, GTM_BRAIN_NO_COMMIT: "1", GTM_BRAIN_NO_COMPILE: "1", GTM_BRAIN_NO_WATCH: "1" };
  const rem = (...a) => spawnSync(process.execPath, [`${P}/scripts/gtm-brain-remember/remember.mjs`, ".", "--by", "ann-lee", "--context", "company", ...a], { cwd: root, env, encoding: "utf8" });
  rem("--content", "Florian Weber is our keynote speaker.", "--people", "Florian Weber", "--new", "Florian Weber");
  rem("--content", "Lena Dumos joined the events team.", "--people", "Lena Dumos", "--new", "Lena Dumos");
  // Since the save-flow lane (16 Nov) a shared first name with a clearly different surname is another person and is
  // saved at once: the earlier version refused it with "no question needed" and cost one more call for the same result.
  const kim = rem("--content", "Florian Kim joined Globex as head of sales.", "--people", "Florian Kim");
  assert.equal(kim.status, 0, kim.stderr + kim.stdout);
  assert.doesNotMatch(kim.stdout + kim.stderr, /looks like Florian Weber/);
  const dumas = rem("--content", "Lena Dumas will host the panel.", "--people", "Lena Dumas");
  assert.equal(dumas.status, 2, "one letter off a known name is still asked");
  assert.match(dumas.stderr, /"Lena Dumas" looks like Lena Dumos \(P4\)/); assert.match(dumas.stderr, /"Lena Dumas": ask "same as X\?"/); assert.match(dumas.stderr, /Ask one question/);
});
