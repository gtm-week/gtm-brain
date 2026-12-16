import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { testDatabase } from './database';
import { scratch, start } from './native-client.mjs';
import { readActivity } from '../../../plugins/gtm-brain/lib/activity.mjs';

process.env.DEMO_MODE = '0';
process.env.CURSOR_SECRET = randomUUID();
const { admin, db } = await testDatabase(56553);
const { handle } = await import('../lib/api');
const { activity } = await import('../lib/activity');
const actor = { id: 'jo', name: 'Jo Chen', role: 'engineer' };
const token = randomUUID();
const api = '/api/v1/companies/fern/';
const at = '2026-12-14T08:00:00Z';
const asEngineer = <T>(fn: (tx: import('../lib/db').Tx) => Promise<T>) =>
  db.transaction('fern', actor.id, fn);
const url = (path: string) => new URL(api + path, 'http://127.0.0.1:47528');
const page = (path: string) => asEngineer((tx) => activity(tx, actor, url(path)));
const get = (path: string) =>
  handle(
    new Request(url(path), {
      headers: { host: '127.0.0.1:47528', authorization: 'Bearer ' + token },
    }),
  );

test('A2 to A4. Checked company reads, account scope, access changes and 4,001 accounts', async (t) => {
  const s = scratch();
  t.after(() => rmSync(s.home, { recursive: true, force: true }));
  const privateText = 'Reported callback due after three introductions.';
  await admin.query("INSERT INTO brain.companies VALUES('fern','Fern','Europe/Vienna',$1,'{}')", [
    at,
  ]);
  await admin.query("INSERT INTO brain.identities VALUES ('jo','Jo Chen'), ('casey','Casey Reed')");
  await admin.query(
    "INSERT INTO brain.memberships(company_id,user_id,role) VALUES('fern','jo','engineer'),('fern','casey','rep')",
  );
  await admin.query("INSERT INTO brain.sessions VALUES($1,'jo',now()+interval '1 hour')", [
    db.hash(token),
  ]);
  const put = (id: string, kind: string, data: object, account?: string) =>
    asEngineer((tx) => db.put(tx, { id, kind, data, account }));
  await put('northwind', 'account', {
    entityId: s.entity,
    people: [s.person],
    name: 'Northwind',
    person: 'Nolan Moss',
    identity: 'verified',
    dealOwner: 'jo',
  });
  await put(
    'source',
    'evidence',
    { text: 'Three introductions sent.', source: 'Sent mail' },
    'northwind',
  );
  await put(
    'report',
    'claim',
    { state: 'current', text: privateText, source: 'source', author: 'casey', at },
    'northwind',
  );
  await put(
    'separate',
    'comment',
    { text: 'A question from another colleague.', author: 'jo', at },
    'northwind',
  );
  await put('z-failure', 'run', {
    state: 'failed',
    owner: 'jo',
    title: 'November audience refresh',
  });
  await put(
    'z-work',
    'work',
    { title: 'Verify buyer feedback', kind: 'feedback', owner: 'casey', status: 'open' },
    'northwind',
  );

  // Exercise the shipped MCP manifest against the service handler. Only this
  // temporary device may make a read through this loopback test transport.
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    if (
      req.method !== 'GET' ||
      !req.url?.startsWith(api + 'activity?') ||
      req.headers.authorization !== 'Bearer ' + token
    ) {
      res.writeHead(404).end();
      return;
    }
    const path = req.url.slice(api.length);
    calls.push(path);
    const r = await get(path);
    res.writeHead(r.status, { 'content-type': 'application/json' }).end(await r.text());
  });
  t.after(() => {
    server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  s.bind({ engineer: 'jo', id: 'fern', token }, { origin: 'http://127.0.0.1:' + address.port });
  const mcp = await start(s);
  try {
    await t.test(
      'a comment never replaces the current claim and withdrawal keeps authorized history',
      async () => {
        const claim = await mcp.query('Nolan Moss', s.project, 'brief');
        assert.ok(claim.includes(privateText));
        assert.match(claim, /current claim.*source/);
        assert.match(claim, /comment.*A question from another colleague/);
        assert.doesNotMatch(claim, /November audience refresh/);
        await asEngineer(async (tx) =>
          db.update(tx, await db.get(tx, 'report'), { state: 'withdrawn', text: null }),
        );
        for (const folder of [s.root, s.project]) {
          const reply = await mcp.query('What happened with Nolan?', folder);
          assert.ok(!reply.includes(privateText));
          assert.match(reply, /claim report r2 .*withdrawn/);
        }
        const history = await (await get('records/report')).json();
        assert.equal(history.versions[1].data.text, privateText);
        assert.equal(history.versions[0].data.state, 'withdrawn');
        assert.ok(!(await (await get('search?q=callback')).text()).includes(privateText));
      },
    );
    await t.test(
      'losing a source invalidates the final check and hides claims and versions',
      async () => {
        const before = await page('activity');
        await admin.query(
          "UPDATE brain.records SET visibility='user:casey' WHERE company_id='fern' AND id='source'",
        );
        await assert.rejects(page('activity?check=1&after=' + before.seal), { status: 409 });
        for (const route of ['export', 'search?q=sent', 'accounts/northwind', 'activity']) {
          const r = await get(route);
          assert.equal(r.status, 200);
          const body = await r.text();
          assert.ok(!body.includes(privateText));
          assert.doesNotMatch(body, /Three introductions sent/);
        }
        assert.equal((await get('records/report')).status, 404);
        const text = await mcp.query('Nolan Moss', s.project, 'brief');
        assert.ok(!text.includes(privateText));
        assert.doesNotMatch(text, /Three introductions sent/);
      },
    );
    await admin.query(
      "INSERT INTO brain.records(company_id,id,kind,data) SELECT 'fern','account-'||n,'account',jsonb_build_object('identity','verified') FROM generate_series(1,4001) n",
    );
    await t.test(
      'the one-day view reads every record once and finds the last failure and responsible owner',
      async () => {
        const begin = performance.now();
        let count = 0;
        const data = await readActivity(
          (path: string) => {
            count++;
            return page(path);
          },
          { from: '2026-12-14', until: '2026-12-15' },
        );
        assert.equal(new Set(data.records.map((r: { id: string }) => r.id)).size, 4005);
        assert.equal(data.records.length, 4005);
        assert.ok(count > 2);
        t.diagnostic(
          '4,001 extra accounts and 4 visible records, ' +
            count +
            ' requests including final check, ' +
            Math.round(performance.now() - begin) +
            ' ms in process',
        );
        const answer = await mcp.query('What failed and what remains open?', s.root, 'answer', {
          today: '2026-12-14',
        });
        assert.match(answer.slice(0, 2000), /November audience refresh/);
        assert.match(answer.slice(0, 2000), /Verify buyer feedback.*Casey Reed/);
        assert.match(answer, /Partial results/);
      },
    );
    await t.test(
      'a page cannot be reused under different permissions or a different account',
      async () => {
        const first = await page('activity');
        assert.ok(first.next);
        await assert.rejects(page('activity?account=northwind&after=' + first.next), {
          status: 409,
        });
        await admin.query(
          "UPDATE brain.records SET visibility='user:casey' WHERE company_id='fern' AND id='account-1'",
        );
        await assert.rejects(page('activity?after=' + first.next), { status: 409 });
      },
    );
    assert.ok(calls.length);
    for (const path of calls)
      assert.doesNotMatch(decodeURIComponent(path), /Nolan|failed|remains|\.codex/);
  } finally {
    await mcp.stop();
    for (const f of readdirSync(s.root, { recursive: true, withFileTypes: true })) {
      if (!f.isFile()) continue;
      const bytes = readFileSync(join(f.parentPath, f.name));
      for (const needle of [token, privateText, 'Three introductions sent.'])
        assert.ok(!bytes.includes(needle), f.name);
    }
  }
});
