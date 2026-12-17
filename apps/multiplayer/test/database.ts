import { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import pg from 'pg';

export async function testDatabase(port = 56551) {
  // Never use an existing database or the component test's two companies. Workers
  // and HTTP clients are exercised separately in api.test.ts.
  const dir = mkdtempSync('/tmp/brain-test-');
  const data = dir + '/pg';
  const run = (bin: string, ...args: string[]) =>
    execFileSync(bin, args, {
      env: { NODE_ENV: 'test', PATH: process.env.PATH, HOME: dir, LC_ALL: 'C' },
    });
  for (const key of Object.keys(process.env)) if (key.startsWith('PG')) delete process.env[key];
  process.env.DATABASE_URL = `postgresql://brain_app@localhost:${port}/postgres?host=${encodeURIComponent(dir)}`;
  const db = await import('../lib/db');
  const admin = new pg.Client({ host: dir, port, user: 'test_owner', database: 'postgres' });
  let running = false;
  before(async () => {
    run(
      'initdb',
      '-D',
      data,
      '-U',
      'test_owner',
      '--auth-local=trust',
      '--auth-host=reject',
      '--no-locale',
      '-E',
      'UTF8',
    );
    appendFileSync(
      data + '/postgresql.conf',
      `\nlisten_addresses = ''\nunix_socket_directories = '${dir}'\nport = ${port}\n`,
    );
    run('pg_ctl', '-D', data, '-l', dir + '/pg.log', '-w', 'start');
    running = true;
    await admin.connect();
    assert.equal((await admin.query('SHOW data_directory')).rows[0].data_directory, data);
    assert.equal(new pg.Client(db.pool.options).host, dir);
    for (const file of readdirSync('migrations')
      .filter((x) => x.endsWith('.sql'))
      .sort())
      await admin.query(readFileSync('migrations/' + file, 'utf8'));
  });
  after(async () => {
    await db.pool.end();
    await admin.end();
    if (running) run('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop');
    rmSync(dir, { recursive: true, force: true });
  });

  return { admin, db };
}
