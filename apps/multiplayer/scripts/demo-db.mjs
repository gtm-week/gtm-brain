// Fixed local databases. Never use an inherited database URL, psqlrc or pg service file.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';

export const run = (bin, args, env = process.env, quiet = false) => {
  const r = spawnSync(bin, args, { stdio: quiet ? 'pipe' : 'inherit', env });
  if (r.error) throw r.error;
  if (r.status !== 0 && quiet) process.stderr.write(r.stderr);
  if (r.status !== 0) throw new Error(`${bin} failed (${r.status})`);
};
export function privatePath(path) {
  const stat = lstatSync(path);
  assert.ok(
    realpathSync(path) === path &&
      stat.uid === process.getuid() &&
      !(stat.mode & 0o077) &&
      !stat.isSymbolicLink(),
    'Expected a private path owned by this user: ' + path,
  );
}

export function sandbox(components, stopOnly) {
  const appPort = components ? '47530' : '47528';
  const port = components ? '56530' : '56528';
  const data = resolve(components ? '.data/components' : '.data/team');
  const pgDir = resolve(data, 'postgres');
  const marker = resolve(data, 'managed.json');
  const envfile = resolve(components ? '.env.components' : '.env.local');
  const admin = `postgresql://demo_owner@127.0.0.1:${port}/brain_m1`;
  const base = `http://127.0.0.1:${appPort}`;
  const expected = {
    DATABASE_URL: admin.replace('demo_owner', 'brain_app'),
    DEMO_ADMIN_DATABASE_URL: admin,
    WORKFLOW_TARGET_WORLD: '@workflow/world-postgres',
    WORKFLOW_POSTGRES_URL: `postgresql://workflow_owner@127.0.0.1:${port}/workflow_m1`,
    WORKFLOW_POSTGRES_WORKER_CONCURRENCY: '4',
    WORKFLOW_POSTGRES_JOB_LOCK_STALE_SECONDS: '5',
    WORKFLOW_LOCAL_BASE_URL: base,
    WORKFLOW_POSTGRES_BASE_URL: base,
    DEMO_MODE: components ? '1' : '0',
    COMPANY_WORKER: '1',
    COMPANY_HTTPS_ORIGIN: 'https://127.0.0.1:47529',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  if (!existsSync(data) && stopOnly) return;
  mkdirSync('.data', { recursive: true, mode: 0o700 });
  assert.equal(realpathSync('.data'), resolve('.data'), 'Refusing a linked .data folder');
  const digest = () => createHash('sha256').update(readFileSync(envfile)).digest('hex');
  if (!existsSync(data)) {
    assert.ok(!existsSync(envfile), 'Unmanaged ' + envfile + '. Use a clean checkout.');
    mkdirSync(data, { mode: 0o700 });
    const text =
      Object.entries({
        ...expected,
        DEMO_WEBHOOK_SECRET: randomBytes(32).toString('hex'),
        CURSOR_SECRET: randomBytes(32).toString('hex'),
      })
        .map(([k, v]) => k + '=' + v)
        .join('\n') + '\n';
    writeFileSync(envfile, text, { flag: 'wx', mode: 0o600 });
    writeFileSync(marker, JSON.stringify({ data, digest: digest() }), { flag: 'wx', mode: 0o600 });
  }
  for (const path of [data, marker, envfile]) privatePath(path);
  const owner = JSON.parse(readFileSync(marker));
  assert.ok(
    owner.data === data && owner.digest === digest(),
    'Unrecognized sandbox or modified environment. Use a clean checkout.',
  );
  const config = parseEnv(readFileSync(envfile, 'utf8'));
  for (const [k, v] of Object.entries(expected)) assert.equal(config[k], v, 'Wrong sandbox: ' + k);
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) => !/^(PG|WORKFLOW_|DEMO_|COMPANY_|DATABASE_URL)/.test(k),
      ),
    ),
    ...config,
  };
  if (existsSync(pgDir)) privatePath(pgDir);
  const pidfile = resolve(pgDir, 'postmaster.pid');
  function running() {
    if (!existsSync(pidfile)) return false;
    privatePath(pidfile);
    const [pid, directory, , activePort] = readFileSync(pidfile, 'utf8').split('\n');
    assert.ok(directory === pgDir && activePort === port, 'Refusing another PostgreSQL cluster');
    const check = spawnSync('pg_ctl', ['-D', pgDir, 'status'], { stdio: 'ignore', env });
    if (check.error) throw check.error;
    if (check.status === 3) return false;
    assert.ok(check.status === 0 && /^\d+$/.test(pid), 'Cannot inspect PostgreSQL');
    const command = spawnSync('ps', ['-ww', '-p', pid, '-o', 'command='], {
      encoding: 'utf8',
      env,
    });
    assert.ok(
      command.stdout?.includes('postgres -D ' + pgDir + ' '),
      'Refusing unrecognized PostgreSQL process',
    );
    return true;
  }
  const psqlArgs = [
    '-Xq',
    '-h',
    '127.0.0.1',
    '-p',
    port,
    '-U',
    'demo_owner',
    '-v',
    'ON_ERROR_STOP=1',
  ];
  const psql = (db, ...args) => run('psql', [...psqlArgs, '-d', db, ...args], env, true);
  function start() {
    if (!running())
      run(
        'pg_ctl',
        [
          '-D',
          pgDir,
          '-l',
          resolve(data, 'postgres.log'),
          '-o',
          `-h 127.0.0.1 -p ${port} -k ''`,
          'start',
        ],
        env,
      );
    assert.ok(running(), 'PostgreSQL unavailable');
  }
  function setup() {
    console.log('Preparing PostgreSQL and the workflow engine on loopback port ' + port);
    if (!existsSync(resolve(pgDir, 'PG_VERSION')))
      run(
        'initdb',
        ['-D', pgDir, '-U', 'demo_owner', '-A', 'trust', '--no-locale', '-E', 'UTF8'],
        env,
        true,
      );
    start();
    const check = spawnSync(
      'psql',
      [
        ...psqlArgs,
        '-d',
        'postgres',
        '-Atc',
        'SHOW data_directory; SELECT datname FROM pg_database; SELECT rolname FROM pg_roles;',
      ],
      { encoding: 'utf8', env },
    );
    if (check.error) throw check.error;
    const [active, ...names] = check.stdout.trim().split('\n');
    assert.ok(check.status === 0 && active === pgDir, 'Refusing another PostgreSQL server');
    if (!names.includes('brain_m1')) psql('postgres', '-c', 'CREATE DATABASE brain_m1');
    if (!names.includes('workflow_owner'))
      psql(
        'postgres',
        '-c',
        'CREATE ROLE workflow_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE',
      );
    if (!names.includes('workflow_m1'))
      psql('postgres', '-c', 'CREATE DATABASE workflow_m1 OWNER workflow_owner');
    for (const file of readdirSync('migrations')
      .filter((f) => /^\d+\.sql$/.test(f))
      .sort())
      psql('brain_m1', '-f', 'migrations/' + file);
    run(resolve('node_modules/.bin/bootstrap'), [], env, true);
    if (components) run(resolve('node_modules/.bin/tsx'), ['scripts/seed.ts'], env);
  }
  function stop() {
    if (running()) run('pg_ctl', ['-D', pgDir, 'stop', '-m', 'fast'], env);
  }
  return { data, envfile, env, appPort, base, setup, start, running, stop };
}
