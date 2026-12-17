import { chromium, expect } from '@playwright/test';
import pg from 'pg';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { api, url } from './helpers.ts';
import { start } from './native-client.mjs';
import {
  planPass,
  buildPrompt,
  excludeFromCapture,
} from '../../../plugins/gtm-brain/lib/capture.mjs';
const suffix = process.argv[2];
assert.match(suffix, /^[0-9a-f]{8}$/);
const state = JSON.parse(readFileSync('.data/native-' + suffix + '.json'));
const { s, ctx, a, dashboard } = state;
const binding = readFileSync(s.file, 'utf8'),
  b = JSON.parse(binding);
assert.equal(
  process.env.DEMO_ADMIN_DATABASE_URL,
  'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
);
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
await db.connect();
const browser = await chromium.launch({
  ...(process.env.GTMB_CHROMIUM
    ? { executablePath: process.env.GTMB_CHROMIUM }
    : { channel: 'chrome' }),
  args: ['--disable-background-networking'],
});
Object.assign(process.env, s.env);
const mcp = await start(s),
  ask = () => mcp.query('What happened with Nolan?');
const { key, body } = state[ctx.id],
  text = body.text;
const report = (token = ctx.repToken, proposed = body, k = key) =>
  api(token, ctx.root + 'work/call-first/outcomes', proposed, k);
const read = (path, token = ctx.token) => api(token, ctx.root + path);
const membership = (active) =>
  db.query(
    'UPDATE brain.memberships SET active=$1,revision=revision+1 WHERE company_id=$2 AND user_id=$3',
    [active, ctx.id, ctx.rep],
  );
const source = (visibility, id = 'introductions') =>
  db.query('UPDATE brain.records SET visibility=$1 WHERE company_id=$2 AND id=$3', [
    visibility,
    ctx.id,
    id,
  ]);
const grant = (enabled) =>
  db.query(
    "UPDATE brain.companies SET settings=jsonb_set(settings,'{outcomeWriters}',$1::jsonb) WHERE id=$2",
    [JSON.stringify(enabled ? [ctx.rep] : []), ctx.id],
  );
const configure = (over) => writeFileSync(s.file, JSON.stringify({ ...b, ...over }));
const getRecords = async () => (await read('day')).body.records;
const all = await getRecords();
const callback = all.find((r) => r.data.kind === 'callback'),
  outcome = all.find((r) => r.data.kind === 'reached');
const version = async () => (await read('records/team-count')).body.versions;
try {
  // Ordinary questions sent directly through the shipped manifest. A useful
  // match must be near the front, not buried in a long company-wide response.
  for (const [question, expected] of [
    ['What happened with Nolan and what remains open?', text],
    ['Did anyone reach Nolan, and who’s calling him back?', callback.id],
    ['Did Casey call Nolan?', text],
    ['What happened while I was away this week?', '72 entries'],
    ['Which campaigns finished?', '72 entries'],
    ['How did Harbor perform?', '72 entries'],
    ['What broke?', 'November audience refresh'],
    ['What failed?', 'November audience refresh'],
    ['Do we have any contradictions?', 'Clay 62'],
    ['Are any scores in conflict?', 'Clay 62'],
    ['What remains open?', 'feedback-first'],
    ['What needs my attention?', 'feedback-first'],
    ['Show the next calls', callback.id],
    ['Which workflows are scheduled?', 'Next enrichment'],
  ]) {
    const answer = await mcp.query(question, s.root, 'answer', { today: '2026-12-14' });
    assert.ok(answer.slice(0, 4000).includes(expected), question);
    assert.doesNotMatch(answer, /Personal shortlist only|Coverage is incomplete/);
  }
  assert.doesNotMatch(await mcp.query('What should I cook for dinner?'), /GTM Brain live evidence/);
  console.log('Verified 14 work questions through MCP and a folder-only control');
  const totals = '5 qualified · 2 drafts · 0 enrollments · 0 sends';
  const review = () => mcp.query('Show team activity for record shortlist');
  assert.ok((await review()).includes(totals));
  await source('user:restricted', 'shortlist-report');
  assert.ok(!(await review()).includes(totals));
  for (const id of ['shortlist', 'shortlist-review'])
    assert.equal((await read('records/' + id)).status, 404);
  await source('shared', 'shortlist-report');
  assert.ok((await review()).includes(totals));
  console.log('D5: separate reported outcomes and open review, protected by source access');
  assert.equal((await read('day', a.token)).status, 404);
  assert.equal((await read('day', a.repToken)).status, 404);
  assert.equal((await read('records/draft', ctx.repToken)).status, 404);
  assert.equal((await read('records/private-margin', ctx.repToken)).status, 404);
  assert.equal((await read('activity?account=northwind&entity=e_wrong')).status, 404);
  assert.equal((await report(ctx.token)).status, 403);
  assert.equal((await report(ctx.repToken, { ...body, text: 'changed' })).status, 409);
  assert.equal((await report(ctx.repToken, body, randomUUID())).status, 409);
  assert.equal(
    (await report(ctx.repToken, { ...body, evidenceId: 'crm-orchard' }, randomUUID())).status,
    422,
  );
  assert.equal(
    (await report(ctx.repToken, { ...body, evidenceId: 'pilot-note' }, randomUUID())).status,
    422,
  );
  await grant(false);
  assert.equal((await report()).status, 403);
  await grant(true);
  assert.equal((await report()).body.callback.id, callback.id);
  assert.equal((await version()).length, 2);
  assert.match((await version())[1].data.text, /two teams/);
  for (const wrong of [
    { version: 9 },
    { company: a.id },
    { links: [...b.links, ...b.links] },
    { links: [{ ...b.links[0], entity: 'e_invalid' }] },
    { actor: a.rep },
    { origin: 'http://127.0.0.1:1' },
  ]) {
    configure(wrong);
    const answer = await ask();
    assert.ok(!answer.includes(text));
    assert.match(answer, /could not be verified/);
  }
  configure({ links: [{ ...b.links[0], projects: [] }] });
  assert.match(await mcp.query('What happened with Nolan?', s.project), /could not be verified/);
  configure({});
  console.log(
    'Wrong company, role, grant, ambiguous link, unsupported version, unavailable source, stale command and history checked',
  );
  const rep = await browser.newContext({ viewport: { width: 1240, height: 940 } });
  await rep.addCookies([
    { name: 'op_session', value: ctx.repToken, url, httpOnly: true, sameSite: 'Strict' },
  ]);
  const p = await rep.newPage();
  p.setDefaultTimeout(7500);
  const forbidden = await Promise.all(
    [
      '/data.json',
      '/entity',
      '/document',
      '/memory-edit',
      '/api/demo/login',
      '/api/v1/companies/' + ctx.id + '/demo/reset',
    ].map((path) => rep.request.get(url + path)),
  );
  assert.ok(forbidden.every((r) => [401, 403, 404, 405].includes(r.status())));
  await p.goto(url + '/#op=record&id=' + outcome.id);
  await expect(p.locator('body')).toContainText(text);
  const local = await browser.newPage();
  await local.goto(dashboard);
  await expect(local.locator('body')).toContainText(text);
  const home = dashboard.split('#')[0];
  const privateTab = await browser.newPage();
  await privateTab.goto(home + '#op=private&id=northwind');
  const personal = privateTab.getByLabel('Private notes');
  await expect(personal).toHaveValue(/Second revision/);
  const localToken = await privateTab.locator('meta[name=gtm-brain-edit]').getAttribute('content');
  const post = (input, project = '', origin = new URL(home).origin, token = localToken) =>
    local.request.post(home + 'desk-action', {
      headers: { origin, 'X-GTM-Brain-Token': token },
      data: { company: ctx.id, project, input, key: randomUUID() },
    });
  const denied = { action: 'transcript', target: 'appointment:ridge-discovery' };
  assert.equal((await post(denied, '', 'https://other.invalid')).status(), 403);
  assert.equal((await post(denied, '', undefined, 'bad')).status(), 403);
  assert.equal((await post(denied, 'launch')).status(), 404);
  assert.equal((await post({ action: 'private', target: 'northwind' }, 'launch')).status(), 403);
  assert.equal((await post({ action: 'other', target: 'northwind' })).status(), 403);
  const transcript = await rep.newPage();
  await transcript.goto(url + '/#op=calls&id=appointment:ridge-discovery&pane=transcript');
  await expect(transcript.locator('main')).toContainText('central team');
  await source('user:restricted', 'appointment:ridge-discovery');
  await expect(transcript.locator('main')).not.toContainText('central team', { timeout: 8500 });
  assert.equal((await read('archive/appointment:ridge-discovery', ctx.repToken)).status, 404);
  assert.equal((await post(denied)).status(), 404);
  await source('engineer', 'appointment:ridge-discovery');
  await expect(transcript.locator('main')).toContainText('central team', { timeout: 8500 });
  await transcript.close();
  const before = (await read('activity')).body;
  let release, held;
  const pause = new Promise((r) => (release = r)),
    waiting = new Promise((r) => (held = r));
  await p.route('**/activity?*', async (route) => {
    const live = await route.fetch();
    if (!route.request().url().includes('after=')) {
      held();
      await pause;
    }
    await route.fulfill({ response: live });
  });
  await p.getByLabel('Refresh', { exact: true }).click();
  await Promise.race([
    waiting,
    new Promise((_, reject) => setTimeout(() => reject(Error('No held read')), 7500)),
  ]);
  await source('user:restricted');
  assert.equal(
    (await read('activity?after=' + encodeURIComponent(before.seal) + '&check=1')).status,
    409,
  );
  release();
  await expect(p.locator('body')).not.toContainText(text, { timeout: 8500 });
  await expect(local.locator('body')).not.toContainText(text, { timeout: 8500 });
  await p.unrouteAll({ behavior: 'wait' });
  await expect(personal).toHaveValue('', { timeout: 8500 });
  await expect(privateTab.locator('body')).not.toContainText('Second revision');
  assert.equal(
    (
      await post({ action: 'private', target: 'northwind', references: ['introductions'] })
    ).status(),
    404,
  );
  for (const path of [
    'day',
    'review',
    'search?q=presenting',
    'export',
    'accounts/northwind',
    'activity',
  ]) {
    const result = await read(path);
    assert.equal(result.status, 200);
    for (const secret of [text, callback.id, outcome.id, 'call-first'])
      assert.ok(!JSON.stringify(result.body).includes(secret), path + ' leaked');
  }
  for (const id of ['call-first', 'introductions', callback.id, outcome.id])
    assert.equal((await read('records/' + id)).status, 404);
  assert.equal((await report()).status, 404);
  assert.ok(!(await ask()).includes(text));
  assert.ok(!(await mcp.query('Nolan Moss', s.root, 'brief')).includes(text));
  assert.equal((await read('records/crm-task')).status, 200);
  await source('shared');
  await expect(p.locator('body')).toContainText(text, { timeout: 8500 });
  await expect(personal).toHaveValue(/Second revision/, { timeout: 8500 });
  await privateTab.close();
  console.log(
    'Private review, transcript, origin, dashboard token and linked scope verified through revocation and restoration',
  );
  const accountTab = await p.context().newPage();
  await accountTab.goto(url + '/#op=accounts&expanded=northwind');
  await local.goto(dashboard.split('#')[0] + '#op=campaigns&expanded=harbor');
  const profile = accountTab.locator('.rt-detail');
  const metrics = local.locator('.rt-detail');
  await expect(profile).toContainText('Final_Company_Score · 62');
  await expect(metrics).toContainText('Harbor · provider activity');
  await source('user:restricted', 'row-54');
  // Revoking Harbor evidence must remove all dependent work. The separate
  // qualification report still authorizes its own review.
  assert.deepEqual(
    (await getRecords())
      .filter((x) => ['campaign-review', 'case'].includes(x.kind))
      .map((x) => x.id),
    ['shortlist-review'],
  );
  await expect(profile).not.toContainText('Final_Company_Score · 62', { timeout: 8500 });
  await expect(metrics).toContainText('No provider metrics saved', { timeout: 8500 });
  await expect(local.locator('.rt')).not.toContainText('72 entries');
  for (const id of ['profile-northwind', 'harbor-stats'])
    assert.equal((await read('records/' + id)).status, 404);
  const revoked = await mcp.query('What campaigns failed this week?');
  assert.doesNotMatch(revoked, /72 entries|Clay 62/);
  await source('shared', 'row-54');
  await expect(profile).toContainText('Final_Company_Score · 62', { timeout: 8500 });
  await expect(metrics).toContainText('Harbor · provider activity', { timeout: 8500 });
  await accountTab.close();
  await local.goto(dashboard);
  console.log(
    'Source revoked during pending response. Open tabs, API, derived work, case, campaign totals, replay and MCP cleared',
  );
  await membership(false);
  await expect(p.locator('body')).not.toContainText(text, { timeout: 8500 });
  assert.equal((await report()).status, 404);
  assert.equal((await read('export', ctx.repToken)).status, 404);
  configure({ token: ctx.repToken, actor: ctx.rep });
  assert.match(await ask(), /could not be verified/);
  configure({});
  await membership(true);
  assert.equal((await report()).body.callback.id, callback.id);
  console.log('Membership revoked separately and restored. Same callback after replay');
  const sessions = join(s.env.CODEX_HOME, 'sessions', '2026', '12', '14');
  mkdirSync(sessions, { recursive: true });
  const fake = (sensitive, folder) => {
    const id = randomUUID(),
      turn = (role, content) => ({
        type: 'response_item',
        payload: { type: 'message', role, content: [{ text: content }] },
      });
    const lines = [
      { type: 'session_meta', payload: { id, cwd: folder } },
      ...(sensitive
        ? [
            {
              type: 'response_item',
              payload: {
                type: 'function_call_output',
                output: JSON.stringify({
                  content: [{ text: '[GTM Brain live evidence] ' + text }],
                }),
              },
            },
            turn('assistant', text),
            turn('user', 'Quoting that again ' + text),
          ]
        : [turn('user', 'Our quarterly review is approved for the autumn season.')]),
    ];
    writeFileSync(
      join(sessions, 'rollout-test-' + id + '.jsonl'),
      lines.map((x) => JSON.stringify(x)).join('\n') + '\n',
    );
    return id;
  };
  const excluded = fake(true, s.project),
    allowed = fake(false, s.root);
  const compacted = fake(false, s.project);
  excludeFromCapture(s.root, compacted);
  renameSync(s.file, s.file + '.off');
  try {
    const pass = planPass(s.root);
    assert.ok(
      !pass.chats.some((c) => c.id === excluded || c.id === compacted) &&
        pass.chats.some((c) => c.id === allowed),
    );
    const prompt = buildPrompt(s.root, pass);
    assert.ok(!String(prompt).includes(text));
    assert.match(String(prompt), /quarterly review/);
    assert.ok(!(await ask()).includes(text));
    const offline = await mcp.dashboard();
    const standalone = await browser.newPage();
    await standalone.goto(offline);
    await expect(standalone.locator('#nav')).toBeVisible();
    assert.equal(await standalone.locator('#live-workspace').count(), 0);
    await standalone.close();
  } finally {
    renameSync(s.file + '.off', s.file);
  }
  await mcp.dashboard();
  assert.ok((await ask()).includes(text));
  assert.equal((await getRecords()).filter((r) => r.data.kind === 'callback').length, 1);
  for (const needle of [text, ctx.token, 'Personal shortlist only']) {
    const hits = execFileSync(
      'node',
      [
        '-e',
        `const fs=require('fs');const p=require('path');const needle=fs.readFileSync(0,'utf8');for(const f of fs.readdirSync('.',{recursive:true})){if(fs.lstatSync(f).isFile()&&fs.readFileSync(f).includes(needle))console.log(f)}`,
      ],
      { cwd: s.root, input: needle, encoding: 'utf8' },
    );
    assert.equal(hits, '', 'persistent copy in Brain: ' + hits);
  }
  console.log(
    'Nightly prompt excludes quoted follow-up. Unrelated chat retained. Disconnect, standalone, reconnect, saved files, indexes and Git clean',
  );
} finally {
  await membership(true);
  await source('shared');
  await source('shared', 'row-54');
  await grant(true);
  await source('shared', 'shortlist-report');
  writeFileSync(s.file, binding);
  await browser.close();
  await mcp.stop();
  await db.end();
}
