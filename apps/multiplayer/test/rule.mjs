import pg from 'pg';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { scratch, start } from './native-client.mjs';
import { provision, deliver, inbound } from './native-fixture.mjs';
import { pool } from '../lib/db.ts';
import { waitFor } from './helpers.ts';
import sample from '../demo/fieldnote.json' with { type: 'json' };

assert.equal(
  process.env.DEMO_ADMIN_DATABASE_URL,
  'postgresql://demo_owner@127.0.0.1:56528/brain_m1',
);
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
await db.connect();
const s = scratch();
const ctx = await provision(db, 'fern-' + randomBytes(4).toString('hex'), s.entity, s.person);
s.bind(ctx);
const client = await start(s);
const rule = (action, options = {}) =>
  client.call('workflow', { action: 'team_' + action, ...options });
try {
  const before = await rule('status');
  assert.match(before, /Active minimum 80/);
  await inbound(ctx);
  const old = (await ctx.read()).find((r) => r.kind === 'run');
  const stale = (await rule('preview', { minimum: 95 })).match(/Preview (preview-[\w-]+)/)[1];
  const preview = await rule('preview', { minimum: 90 });
  assert.match(preview, /outsideCriteria/);
  assert.match(await rule('status'), /Active minimum 80/);
  await assert.rejects(rule('publish', { preview: stale }), /409/);
  const tested = preview.match(/Preview (preview-[\w-]+)/)[1];
  const published = await rule('publish', { preview: tested });
  assert.match(published, /Active minimum 90/);
  const id = published.match(/Publication (publication-[\w-]+)/)[1];
  assert.ok((await rule('publish', { preview: tested })).includes(id));
  const { runId } = await deliver(ctx, sample);
  const rows = await waitFor(ctx.read, (list) =>
    list.some((r) => r.id === runId && r.data.state === 'succeeded'),
  );
  const decision = rows.find((r) => r.kind === 'decision' && r.data.run === runId);
  assert.equal(decision.data.branch, 'outsideCriteria');
  assert.equal(rows.find((r) => r.id === runId).data.publication, id);
  assert.equal(rows.find((r) => r.id === old.id).data.publication, old.data.publication);
  assert.equal(rows.filter((r) => r.kind === 'publication').length, 2);
  assert.equal(rows.find((r) => r.id === 'call-first').data.owner, ctx.rep);
  const status = await rule('status');
  assert.ok(status.includes(runId) && status.includes(decision.id));
  assert.match(await rule('pause'), /Paused/);
  const paused = await deliver(ctx, { ...sample, eventId: 'during-pause', submissionId: 'held' });
  assert.equal(paused.runId, null);
  assert.ok((await ctx.read()).some((r) => r.id === paused.submissionId));
  assert.match(await rule('resume'), /Running/);
  s.bind(ctx, { actor: ctx.rep, token: ctx.repToken });
  await assert.rejects(rule('pause'), /engineer/i);
  console.log(
    'MCP workflow verified draft, stale preview, publication replay, pinned run, pause and role',
  );
} finally {
  await client.stop();
  await pool.end();
  await db.end();
}
