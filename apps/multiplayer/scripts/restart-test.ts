import { spawn } from 'node:child_process';
import { openSync, writeFileSync, mkdirSync } from 'node:fs';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import pg from 'pg';
import { api, login, waitFor, url } from '../test/helpers';
// Run with the main demo stopped. This script owns every process it kills.
try {
  await fetch(url + '/api/session');
  throw new Error(
    'Port 47530 is already in use. Stop the task-owned demo before the restart test.',
  );
} catch (e) {
  if (e instanceof Error && e.message.includes('already in use')) throw e;
}
mkdirSync('output', { recursive: true });
const log = openSync('output/restart-server.log', 'a');
let server: ReturnType<typeof spawn> | undefined;
async function startServer() {
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '47530'],
    { env: process.env, detached: true, stdio: ['ignore', log, log] },
  );
  await waitFor(
    async () => {
      try {
        return await fetch(url + '/api/session');
      } catch {
        return null;
      }
    },
    (r) => r?.status === 401,
    30000,
  );
}
async function crash() {
  if (server?.pid) {
    const exit = once(server, 'exit');
    process.kill(-server.pid, 'SIGKILL');
    await exit;
    server = undefined;
  }
}
if (
  process.env.DEMO_MODE !== '1' ||
  process.env.DEMO_ADMIN_DATABASE_URL !== 'postgresql://demo_owner@127.0.0.1:56530/brain_m1'
)
  throw Error('Wrong sandbox');
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
await db.connect();
try {
  assert.equal(
    (await db.query("SELECT 1 FROM brain.companies WHERE id NOT IN ('relay','verdant')")).rowCount,
    0,
    'Use a fresh component test database',
  );
  await startServer();
  const token = await login();
  const root = 'v1/companies/relay/';
  assert.equal((await api(token, root + 'demo/reset', {})).status, 200);
  const p = await api(token, root + 'publications/preview', {});
  await api(token, root + 'publications', { previewId: p.body.id });
  const results = [];
  for (const fault of ['after-intake', 'after-start']) {
    await api(token, root + 'demo/settings', { fault });
    const body = {
      accountId: 'orchard',
      score: 85,
      eventId: `restart-${fault}`,
      submissionId: `restart-${fault}`,
    };
    const event = await api(token, root + 'demo/event', body);
    assert.equal(event.status, 202);
    const run = event.body.receipt.runId;
    const pending = (await db.query('SELECT acknowledged FROM brain.outbox WHERE run_id=$1', [run]))
      .rows[0];
    assert.equal(pending.acknowledged, false);
    await crash();
    await db.query(
      `UPDATE brain.companies SET settings=settings||'{"fault":null}'::jsonb WHERE id='relay'`,
    );
    const started = Date.now();
    await startServer();
    await waitFor(
      async () => (await api(token, root + 'day')).body.records.find((r: any) => r.id === run),
      (r) => r?.data.state === 'succeeded',
      30000,
    );
    const replay = await api(token, root + 'demo/event', body);
    assert.equal(replay.body.receipt.runId, run);
    assert.equal(replay.body.receipt.duplicate, true);
    const s = (await api(token, root + 'day')).body;
    assert.equal(
      s.records.filter((r: any) => r.kind === 'decision' && r.data.run === run).length,
      1,
    );
    assert.equal(
      s.records.filter(
        (r: any) => r.kind === 'work' && r.account_id === 'orchard' && r.data.kind === 'contact',
      ).length,
      1,
    );
    results.push({
      fault,
      processKilled: true,
      recovered: true,
      recoveryMs: Date.now() - started,
      logicalDecisions: 1,
      openCycleFollowups: 1,
    });
  }
  writeFileSync('output/restart-results.json', JSON.stringify(results, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));
} finally {
  await db.end();
  if (server) await crash();
}
