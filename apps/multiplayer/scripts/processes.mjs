import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export function processName(pid) {
  assert.ok(Number.isSafeInteger(pid) && pid > 1, 'Invalid process ID');
  const r = spawnSync('ps', ['-ww', '-p', String(pid), '-o', 'lstart=', '-o', 'command='], {
    env: { PATH: process.env.PATH, LC_ALL: 'C', TZ: 'UTC' },
    encoding: 'utf8',
  });
  if (r.error) throw r.error;
  const name = r.stdout.trim();
  return name.includes('<defunct>') ? '' : name;
}
export async function stopVerified(pid) {
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 100; i++) {
    await delay(100);
    if (!processName(pid)) return;
  }
  throw Error('Process did not exit: ' + pid);
}
