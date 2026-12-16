// Exercise a physical restore of both databases, including the job store,
// on a private socket. Never replace the original cluster or use a live URL.
import { cpSync, mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { sandbox } from './demo-db.mjs';

process.umask(0o077);
const box = sandbox(true, true);
assert.ok(box && box.running(), 'Set up the component sandbox and run npm test first.');
const source = resolve(box.data, 'postgres');
const tmp = mkdtempSync('/tmp/gtmb-restore-');
const dest = join(tmp, 'restored');
const options = { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: tmp, LC_ALL: 'C' } };
const command = (bin, ...args) => execFileSync(bin, args, options).trim();
const query = (host, sql, db = 'brain_m1') =>
  command(
    'psql',
    '-XAtq',
    '-h',
    host,
    '-p',
    '56530',
    '-U',
    'demo_owner',
    '-d',
    db,
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    sql,
  );
const primary = '127.0.0.1';
function fingerprint(host) {
  const out = {};
  for (const [db, schema] of [
    ['brain_m1', 'brain'],
    ['workflow_m1', 'workflow'],
  ]) {
    const tables = query(
      host,
      "SELECT tablename FROM pg_tables WHERE schemaname='" + schema + "' ORDER BY 1",
      db,
    );
    assert.ok(tables, 'No tables for ' + schema);
    const sql = tables
      .split('\n')
      .map((table) => {
        assert.match(table, /^[a-zA-Z0-9_]+$/);
        return (
          "SELECT '" +
          table +
          "',count(*),md5(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text))) FROM " +
          schema +
          '."' +
          table +
          '" t'
        );
      })
      .join(' UNION ALL ');
    out[db] = query(host, sql, db);
  }
  return out;
}
let stopped = false,
  started = false;
try {
  assert.equal(query(primary, 'SHOW data_directory'), source);
  assert.equal(
    query(
      primary,
      "SELECT count(*) FROM pg_stat_activity WHERE datname IN ('brain_m1','workflow_m1') AND pid<>pg_backend_pid() AND backend_type='client backend'",
    ),
    '0',
    'Stop component clients before backup',
  );
  assert.equal(
    query(primary, "SELECT count(*) FROM brain.companies WHERE id NOT IN ('relay','verdant')"),
    '0',
  );
  const records = Number(query(primary, 'SELECT count(*) FROM brain.records'));
  assert.ok(records > 0);
  const original = fingerprint(primary);
  box.stop();
  stopped = true;
  assert.ok(!existsSync(join(source, 'postmaster.pid')));
  cpSync(source, dest, { recursive: true, errorOnExist: true, force: false });
  command(
    'pg_ctl',
    '-D',
    dest,
    '-l',
    join(tmp, 'restore.log'),
    '-o',
    "-h '' -p 56530 -k " + tmp,
    '-w',
    'start',
  );
  started = true;
  assert.equal(query(tmp, 'SHOW data_directory'), dest);
  assert.deepEqual(fingerprint(tmp), original);
  for (const file of readdirSync('migrations')
    .filter((x) => /^\d+\.sql$/.test(x))
    .sort())
    command(
      'psql',
      '-Xq',
      '-h',
      tmp,
      '-p',
      '56530',
      '-U',
      'demo_owner',
      '-d',
      'brain_m1',
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      'migrations/' + file,
    );
  assert.deepEqual(fingerprint(tmp), original);
  console.log(
    'Restored',
    records,
    'business records. All business and Workflow table fingerprints match before and after migration replay.',
  );
} finally {
  if (started) command('pg_ctl', '-D', dest, '-m', 'fast', '-w', 'stop');
  if (stopped) box.setup();
  if (!existsSync(join(dest, 'postmaster.pid'))) rmSync(tmp, { recursive: true, force: true });
}
