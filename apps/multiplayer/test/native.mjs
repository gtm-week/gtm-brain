import { scratch, start } from './native-client.mjs';
import { provision, harbor, inbound } from './native-fixture.mjs';
import { tableEvidence } from './table-fixture.mjs';
import { deskFixture } from './desk-fixture.mjs';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pool } from '../lib/db.ts';
import { workDir } from '../../../plugins/gtm-brain/lib/brain-paths.mjs';
const suffix = randomBytes(4).toString('hex');
assert.equal(
  process.env.DEMO_ADMIN_DATABASE_URL,
  'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
);
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
await db.connect();
const s = scratch(),
  other = scratch('east'),
  ctx = await provision(db, 'fern-' + suffix, s.entity, s.person);
const a = await provision(db, 'east-' + suffix, other.entity, other.person);
s.bind(ctx);
other.bind(a);
const record = () =>
  writeFileSync('.data/native-' + suffix + '.json', JSON.stringify({ s, other, ctx, a }), {
    mode: 0o600,
  });
record();
console.log('Test', suffix, 'organization', s.entity, 'person', s.person);
const mcp = await start(s);
assert.ok(!(await mcp.query('What happened with Nolan?')).includes('Reached Nolan'));
await mcp.stop();
assert.ok(!existsSync(join(workDir(s.root), 'dash.json')));
console.log('Engineer stopped before inbound');
await db.query(
  `UPDATE brain.companies SET settings=settings||'{"fault":"after-intake"}' WHERE id=$1`,
  [a.id],
);
await inbound(ctx);
await inbound(a, true);
await harbor(ctx);
await tableEvidence(ctx);
await deskFixture(ctx);
console.log('Harbor replay verified');
const read = await ctx.ask('activity?account=northwind&entity=' + s.entity);
assert.equal(read.status, 200, JSON.stringify(read.body).slice(0, 200));
await pool.end();
await db.end();
console.log('Ready for rep');
