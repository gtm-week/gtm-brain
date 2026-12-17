import { processName, stopVerified } from './processes.mjs';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, openSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { privatePath, run, sandbox } from './demo-db.mjs';

process.chdir(resolve(import.meta.dirname, '..'));
process.umask(0o077);
const { values: flags } = parseArgs({
  options: {
    ...Object.fromEntries(
      [
        'components',
        'stop',
        'setup-only',
        'detach',
        'restart',
        'reset',
        'teardown',
        'headless',
      ].map((k) => [k, { type: 'boolean' }]),
    ),
    ...Object.fromEntries(
      ['open', 'query', 'dashboard', 'clock', 'signup'].map((k) => [k, { type: 'string' }]),
    ),
  },
});
const actions = Object.keys(flags).filter((k) => !['components', 'headless'].includes(k));
assert.ok(actions.length <= 1, 'Choose one demo command');
const action = actions[0] ?? 'start';
const components = !!flags.components;
assert.ok(
  !components || ['setup-only', 'stop'].includes(action),
  'Use --components with --setup-only or --stop',
);
assert.ok(!flags.headless || flags.open, 'Use --headless with --open');
if (['open', 'query', 'dashboard'].includes(action))
  assert.ok(['fern', 'east'].includes(flags[action]), 'Use fern or east');

// Compare the OS start time and process name too. A PID on its own is reusable.
function service(pidfile, port) {
  if (!existsSync(pidfile)) return;
  privatePath(pidfile);
  const saved = JSON.parse(readFileSync(pidfile));
  const name = processName(saved.pid);
  if (!name) return;
  assert.ok(
    (name.includes(' next-server (') ||
      name.endsWith('node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ' + port)) &&
      name === saved.name &&
      saved.cwd === process.cwd() &&
      saved.port === port,
    'Refusing unrecognized service PID ' + saved.pid,
  );
  return saved.pid;
}
async function freePort(port) {
  const guard = createServer();
  guard.listen(Number(port), '127.0.0.1');
  await once(guard, 'listening');
  await new Promise((resolve) => guard.close(resolve));
}
async function launch({ base, appPort, env, data }, pidfile) {
  if (!existsSync('.next/BUILD_ID')) run('npm', ['run', 'build'], env);
  console.log('Starting the company service and worker on ' + base);
  const log = openSync(resolve(data, 'app.log'), 'a');
  const child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', appPort],
    { env, detached: true, stdio: ['ignore', log, log] },
  );
  child.unref();
  for (let i = 0; i < 200 && child.exitCode === null; i++) {
    await delay(150);
    const response = await fetch(base + '/api/session', {
      signal: AbortSignal.timeout(1000),
      redirect: 'error',
    }).catch(() => null);
    if (response?.status === 401 && child.exitCode === null) {
      writeFileSync(
        pidfile,
        JSON.stringify({
          pid: child.pid,
          name: processName(child.pid),
          cwd: process.cwd(),
          port: appPort,
        }),
        { mode: 0o600 },
      );
      if (service(pidfile, appPort)) return;
    }
  }
  if (child.exitCode === null) child.kill();
  throw Error('Service unavailable. Check port ' + appPort + ' and ' + resolve(data, 'app.log'));
}

async function main() {
  const box = sandbox(components, ['stop', 'teardown'].includes(action));
  if (!box) return console.log('No sandbox in this checkout.');
  const { data, appPort, env } = box;
  const pidfile = resolve(data, 'app.pid');
  let pid = service(pidfile, appPort);
  const stop = ['stop', 'teardown', 'restart', 'reset'].includes(action);
  if (stop && !components) {
    await freePort('47529').catch(() => {
      throw Error('Close the rep browser or free port 47529 before stopping.');
    });
    if (existsSync('.data/demo.json')) {
      const { stopDashboards } = await import('./demo-state.mjs');
      await stopDashboards();
    }
    if (pid) await stopVerified(pid);
    rmSync(pidfile, { force: true });
    pid = undefined;
  }
  if (action === 'stop') {
    box.stop();
    return console.log('Stopped. Saved data stays in ' + data);
  }
  if (action !== 'teardown' && !existsSync('node_modules/.bin/next')) {
    console.log('Installing dependencies from package-lock.json.');
    run('npm', ['ci', '--no-audit', '--no-fund']);
  }
  if (action === 'restart') box.stop();
  if (!pid && action !== 'setup-only' && action !== 'teardown') await freePort(appPort);
  if (action === 'teardown' && !existsSync(resolve(data, 'pair.json'))) {
    box.stop();
    return console.log('No interactive profiles to remove. Preserved the managed test directory.');
  }
  if (action === 'teardown') box.start();
  else if (!pid) box.setup();
  if (action === 'setup-only') return;
  if (action === 'reset' || action === 'teardown') {
    const { removePair } = await import('./demo-state.mjs');
    const empty = await removePair(box);
    if (action === 'teardown') {
      box.stop();
      if (empty) {
        rmSync(data, { recursive: true });
        rmSync(box.envfile);
      } else console.log('Retained the cluster for other test data.');
      return console.log('Demo stopped and its two sample profiles removed.');
    }
  }
  if (!pid) await launch(box, pidfile);
  if (action === 'detach') return;
  run(
    process.execPath,
    [
      '--import',
      'tsx',
      'scripts/demo-actions.mjs',
      action,
      typeof flags[action] === 'string' ? flags[action] : '',
      ...(flags.headless ? ['headless'] : []),
    ],
    env,
  );
}
await main();
