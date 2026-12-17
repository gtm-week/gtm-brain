// Run only against the checkout's disposable component database. The native
// browser and plugin keep their own service, worker, sessions and databases.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { openSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
const env = process.env;
assert.equal(env.DEMO_MODE, '1');
assert.equal(env.DATABASE_URL, 'postgresql://brain_app@127.0.0.1:56530/brain_m1');
assert.equal(env.WORKFLOW_POSTGRES_URL, 'postgresql://workflow_owner@127.0.0.1:56530/workflow_m1');
const address = 'http://127.0.0.1:47530/api/session';
const probe = () => fetch(address, { signal: AbortSignal.timeout(1500) }).catch(() => null);
assert.equal(await probe(), null, 'Component test port 47530 already in use');
const file = openSync('.data/components/test.log', 'a');
const child = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '47530'],
  { stdio: ['ignore', file, file] },
);
try {
  const end = Date.now() + 20000;
  while (Date.now() < end && child.exitCode === null && (await probe())?.status !== 401)
    await delay(100);
  assert.equal(child.exitCode, null, 'Component server failed to start');
  assert.equal((await probe())?.status, 401);
  const args = process.argv.includes('--benchmark')
    ? ['scripts/benchmark.ts']
    : ['--test', '--test-concurrency=1', 'test/*.test.ts'];
  const r = spawnSync(process.execPath, ['--import', 'tsx', ...args], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} finally {
  if (child.exitCode === null) {
    const done = once(child, 'exit');
    child.kill('SIGTERM');
    await done;
  }
}
