// The normal server must be running with demo routes disabled. No reset.
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { stopDashboards } from './demo-state.mjs';

// Keep this run's dashboards separate from the interactive demo and other tests.
const home = realpathSync(mkdtempSync(join(tmpdir(), 'gtmb-check-')));
const run = (file, ...args) => {
  const r = spawnSync(
    process.execPath,
    ['--env-file=.env.local', '--import', 'tsx', 'test/' + file + '.mjs', ...args],
    {
      encoding: 'utf8',
      stdio: ['ignore', file === 'native' ? 'pipe' : 'inherit', 'inherit'],
      env: file === 'native' ? { ...process.env, TMPDIR: home } : process.env,
    },
  );
  process.stdout.write(r.stdout || '');
  assert.equal(r.status, 0, file + ' failed');
  return r.stdout;
};
const suffix = run('native').match(/^Test ([a-f0-9]{8}) /m)?.[1];
assert.ok(suffix);
const pair = JSON.parse(readFileSync('.data/native-' + suffix + '.json', 'utf8'));
for (const [profile, label] of [
  [pair.s, 'Fern'],
  [pair.other, 'East'],
]) {
  assert.equal(profile.home, join(home, basename(profile.home)));
  assert.equal(profile.root, join(profile.home, label));
  assert.equal(realpathSync(profile.root), profile.root);
}
try {
  run('browser/hand-off', suffix);
  run('browser/refresh');
  run('rule');
  if (process.env.TEST_CODEX_HOME) run('native-host', suffix);
  run('access', suffix);
} finally {
  await stopDashboards(pair);
}
console.log('Native checks passed. Evidence in output/' + suffix);
