import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
test('A1: standalone setup works without the team service or access to personal files', () => {
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'm1-standalone-')));
  const plugin = resolve('../../plugins/gtm-brain');
  // Node's filesystem allow-list prevents setup's optional machine registry from
  // reading or writing any personal host preferences. No HOME/CODEX_HOME override.
  const options = `--permission --allow-fs-read=${plugin} --allow-fs-read=${scratch} --allow-fs-write=${scratch} --allow-child-process`;
  try {
    const result = spawnSync(
      'bash',
      [
        join(plugin, 'scripts/gtm-brain-setup/setup.sh'),
        '--company',
        'Synthetic Standalone',
        '--one-liner',
        'A disposable acceptance-test company',
        '--owner',
        'Demo Owner <owner@standalone.example>',
        '--team',
        'none',
        '--dashboard',
        'on-demand',
      ],
      { cwd: scratch, env: { ...process.env, NODE_OPTIONS: options }, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(scratch, 'AGENTS.md')));
    assert.match(
      readFileSync(join(scratch, 'configuration/settings.yaml'), 'utf8'),
      /Synthetic Standalone/,
    );
    const repeat = spawnSync(
      'bash',
      [
        join(plugin, 'scripts/gtm-brain-setup/setup.sh'),
        '--company',
        'Do not overwrite',
        '--one-liner',
        'Ignored',
        '--owner',
        'Someone Else',
      ],
      { cwd: scratch, env: { ...process.env, NODE_OPTIONS: options }, encoding: 'utf8' },
    );
    assert.notEqual(repeat.status, 0);
    assert.match(
      readFileSync(join(scratch, 'configuration/settings.yaml'), 'utf8'),
      /Synthetic Standalone/,
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
