// Run with the native service. Each test owns a new fictional company.
// Only pause real requests or drop their responses. Never invent API results.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import pg from 'pg';
import { api, url } from '../helpers.ts';
import { provision } from '../native-fixture.mjs';
import { pool } from '../../lib/db.ts';

assert.equal(url, 'http://127.0.0.1:47528');
assert.equal(
  process.env.DEMO_ADMIN_DATABASE_URL,
  'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
);
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
await db.connect();
const browser = await chromium.launch(
  process.env.GTMB_CHROMIUM ? { executablePath: process.env.GTMB_CHROMIUM } : { channel: 'chrome' },
);
after(async () => {
  await browser.close();
  await db.end();
  await pool.end();
});

const button = (p, name) => p.getByRole('button', { name, exact: true });
const card = (p, id = 'call-first') => p.locator('[data-item="' + id + '"]');
const input = (p) => p.getByLabel('Exact wording');
const day = (c) => c.ask('day').then((r) => r.body.records);
async function fixture(t) {
  const id = randomBytes(6).toString('hex');
  const c = await provision(db, 'refresh-' + id, 'company-' + id, 'person-' + id);
  const p = await browser.newPage();
  t.after(() => p.close());
  p.setDefaultTimeout(10000);
  await p
    .context()
    .addCookies([
      { name: 'op_session', value: c.repToken, url, httpOnly: true, sameSite: 'Strict' },
    ]);
  return { c, p };
}

for (const lost of [false, true]) {
  test(
    '409 on final page preserves ' + (lost ? 'the committed retry' : 'an unsaved call'),
    async (t) => {
      const { c, p } = await fixture(t);
      const text = 'Tried Nolan. No answer.';
      await p.goto(url);
      await card(p).getByText('Log outcome').click();
      await input(p).fill(text);
      await p.getByLabel('Call occurred').fill('2026-12-14T08:36');
      const attempts = [];
      await p.route('**/work/call-first/outcomes', async (route) => {
        const req = route.request();
        attempts.push({ key: req.headers()['idempotency-key'], body: req.postDataJSON() });
        if (lost && attempts.length === 1) {
          assert.equal((await route.fetch()).status(), 200);
          return route.abort('failed');
        }
        return route.continue();
      });

      // A regular poll obtains the old seal, then a different write invalidates it.
      const held = Promise.withResolvers();
      let check;
      await p.route(
        '**/activity?*check=1',
        async (route) => {
          check = route.request();
          await held.promise;
          await route.continue();
        },
        { times: 1 },
      );
      try {
        await expect.poll(() => !!check, { timeout: 10000 }).toBe(true);
        if (lost) {
          await button(p, 'Save').click();
          await expect(p.locator('main')).toContainText('Confirmation lost.');
        } else {
          const comment = await c.ask('accounts/northwind/comments', {
            text: 'Jo checked the task.',
          });
          assert.equal(comment.status, 200);
        }
      } finally {
        held.resolve();
      }
      assert.equal((await check.response()).status(), 409);
      await expect(p.locator('main')).toContainText('Company activity unavailable.');
      await expect(card(p)).toBeVisible({ timeout: 10000 });
      await expect(input(p)).toHaveValue(text);
      await expect(p.getByLabel('Call occurred')).toHaveValue('2026-12-14T08:36');
      await button(p, lost ? 'Retry save' : 'Save').click();
      await expect(input(p)).toHaveCount(0);
      assert.equal(attempts.length, lost ? 2 : 1);
      assert.ok(attempts[0].key);
      if (lost) assert.deepEqual(attempts[1], attempts[0]);
      assert.equal(
        (await day(c)).filter((r) => r.kind === 'outcome' && r.data.text === text).length,
        1,
      );
    },
  );
}

test('A stale call needs a fresh review before saving against the new revision', async (t) => {
  const { c, p } = await fixture(t);
  await p.goto(url);
  await card(p).getByText('Log outcome').click();
  await input(p).fill('Second attempt. No reply.');
  const result = await api(c.repToken, c.root + 'work/call-first/outcomes', {
    kind: 'attempt',
    text: 'First attempt. No answer.',
    expectedRevision: 1,
  });
  assert.equal(result.status, 200);
  await button(p, 'Refresh').click();
  await expect(button(p, 'Save')).toBeDisabled();
  await expect(input(p)).toHaveValue('Second attempt. No reply.');
  await expect(p.locator('form')).toContainText('First attempt. No answer.');
  await button(p, 'Use current revision').click();
  await button(p, 'Save').click();
  await expect(input(p)).toHaveCount(0);
  assert.equal((await day(c)).filter((r) => r.kind === 'outcome').length, 2);
});

test('Today follows the clock and a scheduled callback can end without another promise', async (t) => {
  const { c, p } = await fixture(t);
  await p.goto(url);
  await card(p).getByText('Log outcome').click();
  await p.getByLabel('Outcome').selectOption('reached');
  await p.getByLabel('Callback due').fill('2026-12-15T10:00');
  await input(p).fill('Nolan asked for a callback tomorrow at ten.');
  await button(p, 'Save').click();
  await expect(input(p)).toHaveCount(0);
  const callback = (await day(c)).find((r) => r.data.kind === 'callback');
  assert.equal(callback.data.dueAt, '2026-12-15T09:00:00.000Z');
  await button(p, 'Next day').click();
  await expect(card(p, callback.id)).toBeVisible();
  await button(p, 'Today').click();
  await expect(p.getByLabel('Choose day')).toHaveValue('2026-12-14');
  await db.query('UPDATE brain.companies SET clock=$1 WHERE id=$2', ['2026-12-15T09:01Z', c.id]);
  await button(p, 'Refresh').click();
  await expect(p.getByLabel('Choose day')).toHaveValue('2026-12-15');
  const work = card(p, callback.id);
  await expect(work).toContainText('Overdue');
  await work.getByText('Log outcome').click();
  await p.getByLabel('Outcome').selectOption('no-callback');
  await expect(p.getByLabel('Callback due')).toHaveCount(0);
  await input(p).fill('Reached Nolan. No further call requested.');
  await button(p, 'Save').click();
  await expect(input(p)).toHaveCount(0);
  const rows = await day(c);
  assert.equal(rows.filter((r) => r.data.kind === 'callback').length, 1);
  assert.equal(rows.find((r) => r.id === callback.id).data.status, 'fulfilled');
  for (const id of ['feedback-first', 'crm-task'])
    assert.equal(rows.find((r) => r.id === id).data.status, 'open');
});

test('An access rejection clears the draft even after access returns', async (t) => {
  const { c, p } = await fixture(t);
  await p.goto(url);
  await card(p).getByText('Log outcome').click();
  await input(p).fill('Protected wording');
  const grant = (active) =>
    db.query(
      'UPDATE brain.memberships SET active=$1, revision=revision+1 WHERE company_id=$2 AND user_id=$3',
      [active, c.id, c.rep],
    );
  await grant(false);
  // A stale page may hide the draft temporarily. Wait for the session to
  // actually lose the company before restoring access.
  const denied = p.waitForResponse(
    async (r) =>
      r.url() === url + '/api/session' &&
      r.ok() &&
      !(await r.json()).companies.some((x) => x.id === c.id),
  );
  await button(p, 'Refresh').click();
  await denied;
  await expect(p.locator('main')).toContainText(
    'Company activity unavailable. Check access and connection.',
  );
  await expect(input(p)).toHaveCount(0);
  await expect(p.locator('body')).not.toContainText('Nolan');
  await grant(true);
  const rechecked = p.waitForResponse(
    (r) =>
      r.url().includes('/companies/' + c.id + '/activity?') &&
      new URL(r.url()).searchParams.get('check') === '1' &&
      r.ok(),
  );
  await button(p, 'Refresh').click();
  await rechecked;
  await expect(card(p)).toBeVisible();
  await expect(input(p)).toHaveCount(0);
  await card(p).getByText('Log outcome').click();
  await expect(input(p)).toHaveValue('');
});

test('A concurrent correction creates one review and leaves the accepted claim intact', async (t) => {
  const { c, p } = await fixture(t);
  await p.goto(url + '/#op=account&id=northwind');
  await button(p, 'Correct').click();
  const proposed = 'We could try this with four teams.';
  await input(p).fill(proposed);
  const accepted = 'We want to try this with three teams.';
  const result = await c.ask('claims/team-count/corrections', {
    text: accepted,
    evidenceId: 'pilot-note',
    expectedRevision: 1,
  });
  assert.equal(result.status, 200);
  await button(p, 'Save').click();
  await expect(p.locator('main')).toContainText('Correction retained for review');
  await expect(input(p)).toHaveCount(0);
  await expect(p.locator('main')).toContainText(accepted);
  const rows = await day(c);
  assert.equal(rows.filter((r) => r.kind === 'case' && r.data.proposed === proposed).length, 1);
});

test('An unrelated preference keeps a draft private to the original browser identity', async (t) => {
  const { c, p } = await fixture(t);
  await p.goto(url + '/#op=account&id=northwind');
  await button(p, 'Comment').click();
  await input(p).fill('My unsent comment.');
  await card(p).getByText('Keep', { exact: true }).click();
  await expect(card(p)).toContainText('Undo keep');
  await expect(input(p)).toHaveValue('My unsent comment.');
  await p
    .context()
    .addCookies([{ name: 'op_session', value: c.token, url, httpOnly: true, sameSite: 'Strict' }]);
  await button(p, 'Refresh').click();
  await expect(p.locator('footer')).toContainText('Jo Chen');
  await expect(input(p)).toHaveCount(0);
  await expect(card(p)).not.toContainText('Undo keep');
});

test('The Accounts table and search reach the last of 4,001 accounts', async (t) => {
  const { c, p } = await fixture(t);
  const count = (await day(c)).filter((r) => r.kind === 'account').length;
  await db.query(
    `INSERT INTO brain.records(company_id,id,kind,data)
    SELECT $1,'zz-' || lpad(n::text,4,'0'),'account',
      jsonb_build_object('identity','verified','name',CASE WHEN n <> 50 THEN 'Zenith ' || lpad(n::text,4,'0') END)
    FROM generate_series($2::int,4001) n`,
    [c.id, count + 1],
  );
  await p.goto(url + '/#op=accounts&page=161&sort=name');
  await expect(p.locator('.rt-row')).toHaveCount(1, { timeout: 30000 });
  await expect(p.locator('.rt-row')).toContainText('zz-0050');
  await p.getByLabel('Search companies').fill('Zenith 4001');
  await expect(p.locator('.rt-tools')).toContainText('1 of 4001 companies');
  await button(p, 'Details for Zenith 4001').click();
  await button(p, 'Open account').click();
  await button(p, 'Back').click();
  await expect(p.getByLabel('Search companies')).toHaveValue('Zenith 4001');
  await p.getByLabel('Search activity').fill('Zenith');
  await expect(p.locator('.gb-results')).toContainText('40 of ' + (4000 - count));
  await button(p, 'Show more results').click();
  await expect(p.locator('.gb-results')).toContainText('80 of ' + (4000 - count));
  await p.getByLabel('Search activity').fill('Zenith 4001');
  await expect(p.locator('.gb-results')).toContainText('Zenith 4001');
});
