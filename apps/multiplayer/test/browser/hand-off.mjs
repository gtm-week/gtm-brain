import { expect } from '@playwright/test';
import { verifyDesign } from './design.mjs';
import { recoverViews } from './recovery.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { repBrowser, repContext, tls } from '../rep-browser.mjs';
import assert from 'node:assert/strict';
import pg from 'pg';
import { start } from '../native-client.mjs';
import { api } from '../helpers.ts';
const suffix = process.argv[2];
assert.match(suffix, /^[0-9a-f]{8}$/);
const file = '.data/native-' + suffix + '.json',
  state = JSON.parse(readFileSync(file));
const { s, other, ctx, a } = state;
const output = resolve('output', suffix);
import { recorder } from './record.mjs';
const film = recorder(output);
mkdirSync(output, { recursive: true });
assert.equal(
  process.env.DEMO_ADMIN_DATABASE_URL,
  'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
);
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
await db.connect();
const { browser, server } = await repBrowser(s.home);
const errors = [];
async function tab(token, width = 1420) {
  const context = await repContext(browser, token, width);
  const p = await context.newPage();
  p.setDefaultTimeout(7500);
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on('response', (r) => {
    if (r.status() >= 400 && r.status() !== 404)
      console.log('HTTP', r.status(), new URL(r.url()).pathname);
  });
  return p;
}
const shot = (p, name) =>
  p.screenshot({ path: join(output, name + '.png'), fullPage: name !== 'mobile' });
const button = (p, name) => p.getByRole('button', { name, exact: true });
const see = async (p, text) => expect(p.locator('body')).toContainText(text, { timeout: 15000 });
const day = async (p) =>
  expect(p.getByRole('heading', { name: 'Operating Day' })).toBeVisible({ timeout: 10000 });
const callText =
  'Reached Nolan. He was presenting and requested a call Friday at 10. Feedback is still open.';
const altText = 'Reached Nolan. Please call Tuesday at 11 in New York.';
const service = async (c, token = c.token) => (await api(token, c.root + 'day')).body.records;
let mcp, local;
const save = () => writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
async function report(c, text, date, zone, expected) {
  const p = await tab(c.repToken);
  await p.goto(tls);
  await day(p);
  await see(p, 'Call Nolan about the introductions');
  const card = p.locator('[data-item="call-first"]');
  await expect(card).toContainText('Three introductions were sent');
  await expect(card).toContainText('Deal owner Jo Chen');
  await expect(card).toContainText('Casey Reed');
  await expect(card).toContainText('Phone unavailable');
  await expect(card).toContainText('CRM task open');
  if (!(await service(c)).some((x) => x.data.kind === 'attempt')) {
    if (c === ctx) {
      await shot(p, 'rep-day');
      await film.start(p, 'handoff');
      await film.caption(
        p,
        'Did anyone reach Nolan?',
        'Casey owns the call. Jo owns the deal. Three introductions went out.',
      );
      await card.getByText('Three introductions sent').click();
      await see(p, 'Recipient replies and acceptance are unknown');
      await film.caption(
        p,
        'Check the source',
        'The source confirms three sends. Replies are unknown. The feedback call is still open.',
      );
      await button(p, 'Back').click();
      await film.finish(p);
      await p.locator('[data-item="expansion"]').getByText('Snooze 1h').click();
      await expect(p.locator('[data-item="expansion"]')).toHaveCount(0);
      await expect(card).toBeVisible();
      await button(p, 'snoozed').click();
      await see(p, 'Undo snooze');
      await button(p, 'open').click();
      await card.getByText('Open account').click();
      await button(p, 'Correct').click();
      await p.getByLabel('Exact wording').fill('We want to try this with three teams.');
      await button(p, 'Save').click();
      await expect(p.locator('form')).toHaveCount(0);
      await see(p, 'We want to try this with three teams.');
      await button(p, 'Comment').click();
      await p.getByLabel('Exact wording').fill('Consider a fourth team later.');
      await button(p, 'Save').click();
      await expect(p.locator('form')).toHaveCount(0);
      await see(p, 'Consider a fourth team later.');
      await p.locator('nav').getByText('Operating Day').click();
    }
    if (c === ctx) await film.start(p, 'callback');
    await card.getByText('Log outcome').click();
    await p.getByLabel('Exact wording').fill('No answer. Left no message.');
    await p.getByLabel('Call occurred').fill(c === ctx ? '2026-12-14T08:36' : '2026-12-14T02:36');
    await film.caption(
      p,
      'First attempt',
      'No answer. The attempt stays in the history.',
      p.locator('form'),
    );
    await button(p, 'Save').click();
    await expect(p.locator('form')).toHaveCount(0);
    await see(p, 'No answer. Left no message.');
  }
  await card.getByText('Log outcome').click();
  await p.getByRole('combobox', { name: 'Outcome' }).selectOption('reached');
  await p.getByRole('combobox', { name: 'Time zone' }).selectOption(zone);
  await p.getByLabel('Call occurred').fill(c === ctx ? '2026-12-14T08:52' : '2026-12-14T02:52');
  await p.getByLabel('Callback due').fill(date);
  await p.getByLabel('Exact wording').fill(text);
  await film.caption(
    p,
    'Casey reaches Nolan',
    'Nolan asks for a callback on Friday at 10 in Vienna. Feedback is still open.',
    p.locator('form'),
  );
  const keys = [];
  await p.route('**/work/call-first/outcomes', async (r) => {
    const request = r.request();
    keys.push(request.headers()['idempotency-key']);
    if (keys.length === 1) {
      const result = await r.fetch();
      assert.equal(result.status(), 200);
      state[c.id] = { key: keys[0], body: request.postDataJSON() };
      save();
      await r.abort('failed');
    } else await r.continue();
  });
  await button(p, 'Save').click();
  await see(p, 'Confirmation lost');
  await film.caption(
    p,
    'The reply was lost after the save',
    'Retry save repeats the same request. The service recognizes it.',
    button(p, 'Retry save'),
  );
  await button(p, 'Retry save').click();
  await expect(p.locator('form')).toHaveCount(0);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  const duplicates = await db.query(
    'SELECT 1 FROM brain.commands WHERE company_id=$1 AND position($2 in result::text)>0',
    [c.id, text],
  );
  assert.equal(duplicates.rowCount, 0);
  const all = await service(c),
    outcomes = all.filter((r) => r.kind === 'outcome'),
    callbacks = all.filter((r) => r.data.kind === 'callback');
  assert.equal(outcomes.length, 2);
  assert.equal(callbacks.length, 1);
  const result = outcomes.find((r) => r.data.kind === 'reached'),
    cb = callbacks[0];
  assert.equal(result.data.text, text);
  assert.equal(result.data.author, c.rep);
  assert.equal(result.data.occurredAt, '2026-12-14T07:52:00.000Z');
  assert.equal(cb.data.owner, c.rep);
  assert.equal(cb.data.dueAt, expected);
  assert.equal(cb.data.timeZone, zone);
  assert.equal(cb.data.parentWork, 'call-first');
  assert.deepEqual(cb.data.evidence, [result.id]);
  for (const id of ['feedback-first', 'crm-task'])
    assert.equal(all.find((r) => r.id === id).data.status, 'open');
  assert.ok(!all.some((r) => r.kind === 'preference'));
  await see(p, text);
  await p.getByLabel('Choose day').fill(date.slice(0, 10));
  await see(p, 'Call back for introduction feedback');
  console.log('Confirmed lost acknowledgement and retry', c.id, result.id, cb.id, expected, zone);
  if (c === ctx) await shot(p, 'callback-day');
  await film.caption(
    p,
    'One Friday callback for Casey',
    'Jo still owns the deal. Feedback and CRM task completion each need proof.',
  );
  await film.finish(p);
  return p;
}
async function checkTables(p, profile) {
  const table = p.locator('.rt');
  const nav = (label) => p.locator('.gb nav').getByText(label, { exact: true }).click();
  await nav('Accounts');
  await expect(table.locator('.rt-row')).toHaveCount(7);
  await expect(table.locator('.rt-row').first()).toContainText('Orchard Systems');
  await expect(table.locator('thead')).toContainText('Attio');
  await expect(table.locator('thead')).toContainText('Clay');
  await expect(table.locator('thead')).toContainText('ZYNT');
  await shot(p, profile + '-accounts');
  await button(table, 'Sources').click();
  await expect(table).toContainText('Refresh interrupted');
  await button(table, 'Sources').click();
  await button(table, 'Filters').click();
  await table.getByLabel('Missing field').selectOption('Annual revenue');
  await expect(table.locator('.rt-row')).toHaveCount(5);
  await table.getByLabel('Diagnosis').selectOption('Withheld rows');
  await expect(table.locator('.rt-row')).toHaveCount(1);
  await button(table, 'Clear').click();
  await table.getByLabel('Sort by').selectOption('name');
  await expect(table.locator('.rt-row').first()).toContainText('Clover Labs');
  const filter = p.getByPlaceholder('Filter companies or people');
  await filter.fill('Nolan');
  await button(table, 'Details for Northwind Studio').press('Enter');
  await expect(table).toContainText('CRM fit · 85');
  await expect(table).toContainText('Final_Company_Score · 62');
  await table.getByText('Harbor prospects / Signups · row 54').click();
  await see(p, 'Domain missing. Hold for verification.');
  await button(p, 'Back').first().click();
  await button(table, 'Open account').click();
  await button(p, 'Back').first().click();
  await expect(filter).toHaveValue('Nolan');
  await expect(table).toContainText('Held · Missing verified domain');
  await nav('Campaigns');
  await button(table, 'Woodpecker').click();
  await expect(table.locator('.rt-row')).toHaveCount(1);
  await expect(table.locator('.rt-row')).toContainText('No linked run');
  await button(table, 'HeyReach').click();
  await button(table, 'Details for Harbor · Product lab').click();
  await expect(table.locator('.rt-row td').nth(3)).toHaveText('0');
  await expect(table.locator('.rt-row td').nth(5)).toHaveText('76');
  await expect(table).toContainText('Verified import receipt');
  await shot(p, profile + '-campaign');
  await table.getByText('Harbor · provider activity').click();
  await see(p, 'winter-activity');
  await button(p, 'Back').first().click();
  await expect(table.locator('.rt-row')).toHaveCount(1);
  await expect(table).toContainText('No verified domain for row 54');
  await button(table, 'All campaigns').click();
  for (const width of [390, 768, 1024, 1420]) {
    await p.setViewportSize({ width, height: 900 });
    for (const selector of ['.rt-box', 'body'])
      assert.ok(
        await p.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        profile + ' overflow ' + selector + ' at ' + width,
      );
  }
  console.log(
    profile,
    'verified table filters, field and campaign sources, mobile layout and return navigation',
  );
}
async function inspect() {
  mcp = await start(s);
  const all = await service(ctx),
    result = all.find((r) => r.data.kind === 'reached'),
    cb = all.find((r) => r.data.kind === 'callback');
  const question = 'What happened with Nolan and what remains open?';
  const check = [
    ctx.id,
    s.entity,
    s.person,
    'call-first',
    result.id,
    'r1',
    callText,
    ctx.rep,
    'Casey Reed',
    'Jo Chen',
    cb.id,
    cb.data.dueAt,
    'Europe/Vienna',
    'introductions',
    'Refresh interrupted',
    'last successful check 2026-12-14T07:54',
    'feedback-first',
    'crm-task',
    result.data.occurredAt,
    'We want to try this with three teams.',
  ];
  for (const [name, folder, mode, query] of [
    ['company', s.root, 'answer', question],
    ['project', s.project, 'answer', question],
    ['brief', s.root, 'brief', 'Northwind Studio'],
    ['person', s.project, 'brief', 'Nolan Moss'],
  ]) {
    const answer = await mcp.query(query, folder, mode);
    writeFileSync(join(output, name + '.txt'), answer);
    for (const value of check) assert.ok(answer.includes(value), name + ' missing ' + value);
    if (name === 'company') assert.match(answer, /Nolan Moss.*0 notes/);
    assert.doesNotMatch(
      answer,
      /What these notes do not hold|Nothing saved in this chat|holds no notes yet|Personal shortlist only|snoozeUntil|Not found: no note/,
    );
  }
  console.log('Same outcome, owners, correction, time, callback and open states on 4 native reads');
  const weekly = await mcp.query(
    'What happened while I was away this week? Which campaigns finished, runs failed or are scheduled, and what contradictions remain?',
    s.root,
    'answer',
    { today: '2026-12-14' },
  );
  writeFileSync(join(output, 'weekly.txt'), weekly);
  for (const value of [
    '72 entries',
    '53 completed',
    '9 failed',
    '8 excluded',
    '2 stopped',
    '0 enrollments',
    '5 qualified · 2 drafts · 0 enrollments · 0 sends',
    'Review the drafts for Liv and Val',
    'No linked run',
    'November audience refresh',
    'scheduled',
    'missed',
    'unknown',
    'CRM 85',
    'Clay 62',
    'Refresh interrupted',
    'last successful check',
    callText,
  ])
    assert.ok(weekly.includes(value), 'weekly missing ' + value);
  const dashboard = await mcp.dashboard(),
    linked = await mcp.dashboard(s.project);
  state.dashboard = dashboard;
  state.linked = linked;
  save();
  console.log('open_dashboard', dashboard, linked);
  local = await tab();
  await local.goto(dashboard);
  await day(local);
  await see(local, 'Casey Reed');
  await see(local, 'CRM incomplete');
  await shot(local, 'engineer-day');
  await local.getByText(callText, { exact: false }).first().click();
  await see(local, result.id);
  await see(local, callText);
  await button(local, 'Open account').click();
  await see(local, s.entity);
  await see(local, callText);
  await see(local, 'Collect feedback');
  await see(local, 'Verify CRM task completion');
  await shot(local, 'account');
  await button(local, 'Open entity').click();
  await see(local, 'Northwind Studio');
  await local.goBack();
  await see(local, 'Call back for introduction feedback');
  await verifyDesign(local);
  for (const section of [
    'Overview',
    'Configuration',
    'Entities',
    'Memories',
    'Skills',
    'Workflows',
    'Private reviews',
  ]) {
    await local.locator('#live-workspace nav').getByText(section, { exact: true }).click();
    if (section === 'Private reviews') await see(local, 'Personal shortlist only');
    else {
      const view = {
        Overview: 'home',
        Configuration: 'config',
        Entities: 'entities',
        Memories: 'notes',
        Skills: 'workflows',
        Workflows: 'workflows',
      }[section];
      await expect(local.locator('.app .view.on')).toHaveAttribute('data-view', view);
      if (section === 'Skills') await expect(local.locator('#pw-skills')).toBeVisible();
    }
  }
  const navigate = (label) =>
    local.locator('#live-workspace nav').getByText(label, { exact: true }).click();
  await navigate('Configuration');
  await local
    .locator('.app button[data-doc]')
    .filter({ hasText: 'Strategy' })
    .first()
    .evaluate((b) => b.click());
  await local.locator('#doc-edit-btn').click();
  const input = local.locator('#doc-text');
  const original = await input.inputValue();
  const draft = original + '\nUnsent draft in a temporary browser.';
  await input.fill(draft);
  await navigate('Operating Day');
  await day(local);
  await local.goBack();
  await expect(input).toHaveValue(draft);
  await input.fill(original);
  await checkTables(local, 'native');
  await see(local, 'Autumn operators');
  await see(local, 'No linked run');
  await film.start(local, 'investigation');
  await local
    .getByText(/72 entries/)
    .first()
    .click();
  await film.caption(
    local,
    'Harbor campaign review',
    '72 entries. 53 completed, 9 failed, eight excluded, two stopped. No enrollments.',
  );
  await button(local, 'failed').click();
  await expect(local.locator('[data-entry]')).toHaveCount(9);
  await shot(local, 'harbor');
  await film.caption(
    local,
    'Filter to 9 failures',
    'Open the run for entry 54. It has no verified domain.',
  );
  await local.locator('[data-entry="entry-54"]').getByText('Inspect run').click();
  await see(local, 'No verified domain for row 54');
  await film.caption(
    local,
    'Check the last successful step',
    'The workbook was checked. Follow the evidence back to Clay.',
  );
  await local.getByText('Clay · Harbor prospects · row 54', { exact: true }).first().click();
  await see(local, 'Transfer confirmed by receipt 54');
  await film.caption(
    local,
    'Inspect the source row',
    'A transfer receipt and a score of 62 do not verify a domain.',
  );
  await button(local, 'Back').first().click();
  await button(local, 'Open definition').click();
  await see(local, 'Match a verified company domain');
  await film.caption(
    local,
    'Read the rule that ran',
    'Version 3 holds unresolved rows for review.',
  );
  await button(local, 'Back').first().click();
  await button(local, 'Back').first().click();
  await expect(local.locator('[data-entry]')).toHaveCount(9);
  await see(local, 'entry-54');
  await expect(local.locator('[data-entry="entry-54"]')).toBeFocused();
  await film.caption(
    local,
    'Return to entry 54',
    'The failed filter and focus survive the trip back. No retry or send was requested.',
  );
  await film.finish(local);
  const follow = await mcp.query(
    'Review the current evidence and open responsibilities for record enrichment. Check access before quoting it.',
  );
  assert.ok(
    follow.includes('No verified domain for row 54') &&
      follow.includes(dashboard.split('#')[0] + '#op=record&id=enrichment'),
  );
  await local.locator('#live-workspace nav').getByText('Shared workflows').click();
  await see(local, 'First verified result');
  await local.locator('#live-workspace nav').getByText('Team review').click();
  await see(local, 'Monday qualification');
  await see(local, 'November audience refresh');
  await see(local, 'Clay 62');
  await see(local, 'Refresh interrupted');
  await shot(local, 'review');
  await local.keyboard.press('Meta+k');
  await local.getByLabel('Search activity').fill('Autumn operators');
  await expect(local.locator('.gb-results')).toContainText('Autumn operators');
  await local.keyboard.press('Escape');
  await expect(local.locator('.gb-results')).toHaveCount(0);
  const repDesk = await tab(ctx.repToken);
  await repDesk.goto(tls);
  await day(repDesk);
  await recoverViews({ local, rep: repDesk, ctx, shot });
  await repDesk.close();
  await local.goto(linked);
  await local.reload();
  await day(local);
  await see(local, callText);
  await see(local, 'launch');
  await see(local, 'CRM incomplete');
  await local.setViewportSize({ width: 390, height: 844 });
  await shot(local, 'mobile');
  assert.ok(await local.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await local.setViewportSize({ width: 1420, height: 980 });
  console.log(
    'Verified navigation, linked dashboard, campaign trace, review, mobile and private ledger',
  );
}
try {
  if (!state[ctx.id])
    await report(ctx, callText, '2026-12-18T10:00', 'Europe/Vienna', '2026-12-18T09:00:00.000Z');
  if (!state[a.id])
    await report(a, altText, '2026-12-22T11:00', 'America/New_York', '2026-12-22T16:00:00.000Z');
  const alternate = await start(other);
  try {
    const cb = (await service(a)).find((r) => r.data.kind === 'callback');
    const answer = await alternate.query(
      'What happened with Nolan and what remains open?',
      other.project,
    );
    for (const v of [
      a.id,
      other.entity,
      altText,
      cb.id,
      '2026-12-22T16:00:00.000Z',
      'America/New_York',
    ])
      assert.ok(answer.includes(v), v);
    assert.ok(!answer.includes(callText));
    const page = await tab();
    await page.goto(await alternate.dashboard(other.project));
    await day(page);
    await see(page, altText);
    await see(page, '2026-12-22 11:00 America/New_York');
    await shot(page, 'alternate');
    await page.close();
    console.log('Second independent folder, project, time zone and non-Friday match');
  } finally {
    await alternate.stop();
  }
  const rep = await tab(ctx.repToken);
  await rep.goto(tls);
  await day(rep);
  await checkTables(rep, 'rep');
  await rep.close();
  await inspect();
  assert.deepEqual(errors, []);
} catch (e) {
  for (const [n, p] of browser
    .contexts()
    .flatMap((c) => c.pages())
    .entries()) {
    await shot(p, 'failure-' + n).catch(() => {});
    console.error(p.url(), (await p.locator('body').innerText()).slice(0, 500));
  }
  throw e;
} finally {
  await mcp?.stop();
  await browser.close();
  server.close();
  await db.end();
}
