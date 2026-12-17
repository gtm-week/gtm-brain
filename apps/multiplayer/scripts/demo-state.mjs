import {
  existsSync,
  mkdtempSync,
  realpathSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { workDir } from '../../../plugins/gtm-brain/lib/brain-paths.mjs';
import { processName, stopVerified } from './processes.mjs';
import { privatePath } from './demo-db.mjs';

export const stateFile = resolve(import.meta.dirname, '../.data/demo.json');
const marker = resolve(import.meta.dirname, '../.data/team/pair.json');
const seal = (home) => join(home, '.company-demo');
export function reservePair() {
  assert.ok(!existsSync(marker), 'Interrupted setup. Run npm run demo -- --reset.');
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'gtm-brain-demo-')));
  const suffix = randomBytes(4).toString('hex');
  writeFileSync(marker, JSON.stringify({ home, suffix }), { flag: 'wx', mode: 0o600 });
  writeFileSync(seal(home), marker + ':' + suffix, { flag: 'wx', mode: 0o600 });
  return { home, suffix };
}
function pair() {
  privatePath(marker);
  const { home, suffix } = JSON.parse(readFileSync(marker));
  assert.match(suffix, /^[a-f0-9]{8}$/);
  assert.match(basename(home), /^gtm-brain-demo-[a-zA-Z0-9]{6}$/);
  if (existsSync(home)) {
    privatePath(home);
    privatePath(seal(home));
    assert.equal(
      readFileSync(seal(home), 'utf8'),
      marker + ':' + suffix,
      'Unrecognized scratch directory',
    );
  }
  return { home, suffix };
}
export function readPair() {
  const { home, suffix } = pair();
  privatePath(stateFile);
  const state = JSON.parse(readFileSync(stateFile));
  for (const [s, ctx, team] of [
    [state.s, state.ctx, 'fern'],
    [state.other, state.a, 'east'],
  ]) {
    assert.equal(ctx.id, team + '-' + suffix);
    assert.equal(s.root, join(s.home, team === 'fern' ? 'Fern' : 'East'));
    assert.equal(s.project, join(s.home, 'Launch'));
    assert.ok(s.home === join(home, basename(s.home)) && s.env.HOME === s.home);
  }
  return state;
}
export async function stopDashboards({ s, other } = readPair()) {
  for (const { root } of [s, other]) {
    const file = join(workDir(root), 'dash.json');
    if (!existsSync(file)) continue;
    const { pid } = JSON.parse(readFileSync(file));
    if (!pid) continue;
    const name = processName(pid);
    if (!name) continue;
    assert.ok(name.endsWith('/server/dash.mjs ' + root), 'Refusing unrecognized dashboard process');
    await stopVerified(pid);
  }
}
// Native test companies can share the cluster. Keep their rows and workflow checkpoints.
export async function removePair(box) {
  if (!existsSync(marker)) return false;
  const { home, suffix } = pair();
  const ids = ['fern-' + suffix, 'east-' + suffix];
  const users = ids.flatMap((id) => ['owner-' + id, 'rep-' + id]);
  const { default: pg } = await import('pg');
  const db = new pg.Client({ connectionString: box.env.DEMO_ADMIN_DATABASE_URL });
  await db.connect();
  try {
    assert.equal(
      (await db.query('SHOW data_directory')).rows[0].data_directory,
      join(box.data, 'postgres'),
    );
    await db.query('BEGIN');
    for (const table of ['deliveries', 'commands', 'records', 'memberships'])
      await db.query('DELETE FROM brain.' + table + ' WHERE company_id=ANY($1)', [ids]);
    await db.query('DELETE FROM brain.companies WHERE id=ANY($1)', [ids]);
    await db.query('DELETE FROM brain.sessions WHERE user_id=ANY($1)', [users]);
    await db.query('DELETE FROM brain.identities WHERE id=ANY($1)', [users]);
    const empty =
      (
        await db.query(`SELECT 1 FROM brain.companies
      UNION ALL SELECT 1 FROM pg_database
        WHERE datname NOT IN ('template0', 'template1', 'postgres', 'brain_m1', 'workflow_m1')
      LIMIT 1`)
      ).rowCount === 0;
    await db.query('COMMIT');
    rmSync(home, { recursive: true, force: true });
    rmSync(stateFile, { force: true });
    rmSync(marker);
    return (
      empty &&
      readdirSync(box.data).every((file) =>
        ['app.log', 'managed.json', 'postgres', 'postgres.log'].includes(file),
      )
    );
  } finally {
    await db.end();
  }
}
