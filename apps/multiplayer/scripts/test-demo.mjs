// Requires empty demo state. The component sandbox and its evidence may coexist.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { readPair, stateFile } from './demo-state.mjs';
import { sandbox } from './demo-db.mjs';

process.chdir(resolve(import.meta.dirname, '..'));
const managed = ['.env.local', '.data/team', stateFile];
const clean = () => managed.every((path) => !existsSync(path));
assert.ok(clean(), 'Use a clean checkout. This test never takes over a running demo.');
function demo(...args) {
  const r = spawnSync(process.execPath, ['scripts/demo.mjs', ...args], { stdio: 'inherit' });
  assert.equal(r.status, 0, 'demo ' + args.join(' '));
}
async function inspect(sql, params = []) {
  const { default: pg } = await import('pg');
  const box = sandbox(false, true);
  assert.ok(box?.running());
  const db = new pg.Client({ connectionString: box.env.DEMO_ADMIN_DATABASE_URL });
  await db.connect();
  try {
    assert.equal(
      (await db.query('SHOW data_directory')).rows[0].data_directory,
      resolve(box.data, 'postgres'),
    );
    return (await db.query(sql, params)).rows;
  } finally {
    await db.end();
  }
}
try {
  demo();
  const first = readPair();
  for (const path of [stateFile, '.env.local', first.s.file, first.other.file])
    assert.equal(statSync(path).mode & 0o077, 0);
  assert.notEqual(first.ctx.id, first.a.id);
  const policies = await inspect(
    "SELECT company_id, data->'spec'->'policy'->'qualification'->>'kind' AS kind FROM brain.records WHERE kind='publication' ORDER BY company_id",
  );
  assert.deepEqual(policies, [
    { company_id: first.a.id, kind: 'category' },
    { company_id: first.ctx.id, kind: 'score' },
  ]);
  demo('--open=fern', '--headless');
  demo('--open=east', '--headless');
  const pidfile = '.data/team/app.pid';
  const original = readFileSync(pidfile);
  try {
    writeFileSync(pidfile, JSON.stringify({ ...JSON.parse(original), pid: process.pid }));
    const r = spawnSync(process.execPath, ['scripts/demo.mjs', '--stop'], { encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Refusing unrecognized service PID/);
  } finally {
    writeFileSync(pidfile, original);
  }
  demo('--clock=2026-12-15T08:00:00Z');
  demo('--restart');
  assert.equal(readPair().s.root, first.s.root);
  assert.equal(
    (await inspect("SELECT id FROM brain.companies WHERE clock='2026-12-15T08:00:00Z'")).length,
    2,
  );
  await inspect(
    "INSERT INTO brain.companies(id,name,clock) VALUES('preserve','Unrelated test',now())",
  );
  demo('--reset');
  const next = readPair();
  assert.notEqual(next.ctx.id, first.ctx.id);
  for (const s of [first.s, first.other]) assert.ok(!existsSync(s.home));
  const companies = await inspect('SELECT id FROM brain.companies ORDER BY id');
  assert.deepEqual(
    companies.map((r) => r.id),
    [next.a.id, next.ctx.id, 'preserve'],
  );
  await inspect("DELETE FROM brain.companies WHERE id='preserve'");
} finally {
  demo('--teardown');
}
assert.ok(clean());
console.log(
  'Verified both browser sessions, private files, PID refusal, restart, clock, scoped reset and teardown.',
);
