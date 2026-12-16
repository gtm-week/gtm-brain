import nolan from '../demo/nolan.json' with { type: 'json' };
import { seed } from '../lib/seed.ts';
import { transaction, put, get, update, hash } from '../lib/db.ts';
import { signature } from '../lib/intake.ts';
import { api, url, waitFor } from './helpers.ts';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
export async function provision(db, id, entity, person) {
  const rep = 'rep-' + id,
    engineer = 'owner-' + id;
  await seed(false, { id, engineer, rep, entity, person });
  const session = async (user) => {
    const token = randomBytes(32).toString('hex');
    await db.query("INSERT INTO brain.sessions VALUES($1,$2,now()+interval '24 hours')", [
      hash(token),
      user,
    ]);
    return token;
  };
  const repToken = await session(rep),
    token = await session(engineer);
  const root = 'v1/companies/' + id + '/';
  const ask = (path, body, key) => api(token, root + path, body, key);
  const read = async () => (await ask('activity')).body.records;
  const preview = await ask('publications/preview', {});
  assert.equal(preview.status, 200);
  const published = await ask('publications', { previewId: preview.body.id });
  assert.equal(published.status, 200);
  return { rep, engineer, id, entity, repToken, token, root, ask, read };
}
export async function deliver(ctx, event, valid = true) {
  const body = JSON.stringify(event);
  const stamp = String(Date.now());
  const res = await fetch(url + '/api/v1/events/form-' + ctx.id, {
    method: 'POST',
    redirect: 'error',
    body,
    headers: {
      'content-type': 'application/json',
      'x-event-timestamp': stamp,
      'x-event-signature': valid ? signature(body, stamp, 'form-' + ctx.id) : 'invalid',
    },
  });
  const result = await res.json();
  assert.equal(res.status, valid ? 202 : 401, result.error);
  return result;
}
export async function inbound(ctx, interrupted = false) {
  const event = ctx.id.startsWith('east-') ? { ...nolan, values: { segment: 'priority' } } : nolan;
  await deliver(ctx, event, false);
  const first = await deliver(ctx, event),
    other = await deliver(ctx, event);
  assert.ok(first.runId && other.duplicate && first.runId === other.runId);
  if (interrupted)
    await transaction(ctx.id, ctx.engineer, (tx) =>
      tx.query("UPDATE brain.companies SET settings=settings-'fault' WHERE id=$1", [ctx.id]),
    );
  const snapshot = await waitFor(
    async () => (await ctx.ask('day')).body.records,
    (rows) => rows.some((r) => r.id === first.runId && r.data.state === 'succeeded'),
  );
  assert.equal(snapshot.filter((r) => r.kind === 'decision').length, 1);
  assert.equal(snapshot.filter((r) => r.kind === 'submission').length, 2);
  assert.deepEqual(snapshot.find((r) => r.id === first.runId).data.handoffs, ['call-first']);
  assert.equal(snapshot.find((r) => r.id === 'call-first').data.owner, ctx.rep);
  console.log('Verified signed intake, replay, assignment and decision', ctx.id, first.runId);
}
export async function harbor(ctx) {
  const at = '2026-12-13T16:30:00.000Z',
    owner = ctx.engineer;
  await transaction(ctx.id, owner, async (tx) => {
    const write = (id, kind, data, account = 'northwind') => put(tx, { id, kind, data, account });
    await write('harbor', 'campaign', {
      name: 'Harbor · Product lab',
      source: 'HeyReach',
      status: 'Finished',
      active: false,
      checkedAt: at,
      audienceSource: 'Clay · Harbor prospects',
      transfer: 'Verified import receipt',
      run: 'enrichment',
    });
    await write('legacy', 'campaign', {
      name: 'Autumn operators',
      source: 'Woodpecker',
      status: 'Finished',
      active: false,
      checkedAt: '2026-10-12T10:00:00Z',
      audienceSource: 'Historical list · transfer unknown',
    });
    await write('row-54', 'evidence', {
      title: 'Clay · Harbor prospects · row 54',
      workbook: 'Harbor prospects',
      row: 54,
      campaign: 'harbor',
      source: 'Clay',
      sourceId: 'harbor-54',
      text: 'Fit score 62. Missing verified domain. Transfer confirmed by receipt 54.',
      occurredAt: '2026-12-12T10:00:00Z',
    });
    await write('fit-85', 'evidence', {
      title: 'CRM · fit score 85',
      source: 'CRM',
      text: 'Fit score 85',
      occurredAt: '2026-12-14T07:00:00Z',
    });
    await write('fit-review', 'case', {
      title: 'Conflicting fit scores',
      state: 'open',
      owner,
      reason: 'Clay 62 on 12 Dec and CRM 85 on 14 Dec. Verify the domain before using fit.',
      impact: 'Hold qualification for the next campaign.',
      dueAt: '2026-12-14T12:00:00Z',
      evidence: ['row-54', 'fit-85'],
    });
    await write('check-domain', 'definition', {
      title: 'Verify company domains',
      version: 3,
      state: 'published',
      text: 'Match a verified company domain before scoring. Hold unresolved rows for review.',
    });
    await write('enrichment', 'run', {
      title: 'Harbor enrichment',
      state: 'partial',
      campaign: 'harbor',
      owner,
      expectedAt: at,
      startedAt: at,
      attempts: 2,
      definition: 'check-domain',
      step: 'Workbook checked',
      error: 'No verified domain for row 54',
      next: 'Verify domain before retry',
      dueAt: '2026-12-15T08:00:00Z',
      evidence: ['row-54'],
    });
    // A historical report has its own source and owner. Successful execution
    // alone does not assert a delivery, a send or an enrollment.
    await write(
      'shortlist-report',
      'evidence',
      {
        title: 'Audience review report',
        source: 'Qualification workbook',
        sourceId: 'review-2026-12-11',
        text: 'Qualified Sam, Ken, Liv, Val and Robin. Drafts for Liv and Val. No enrollments or sends.',
        occurredAt: '2026-12-11T13:00:00Z',
      },
      null,
    );
    await write(
      'shortlist-review',
      'case',
      {
        title: 'Review the drafts for Liv and Val',
        state: 'open',
        owner,
        reason: 'Confirm the recipient and wording before taking any action.',
        dueAt: '2026-12-15T10:00:00Z',
        evidence: ['shortlist-report'],
      },
      null,
    );
    await write(
      'shortlist',
      'run',
      {
        title: 'December qualification',
        state: 'succeeded',
        owner,
        startedAt: '2026-12-11T12:45:00Z',
        expectedAt: '2026-12-11T12:45:00Z',
        step: 'Qualification completed',
        results: { qualified: 5, drafts: 2, enrollments: 0, sends: 0 },
        next: 'Review the drafts for Liv and Val',
        handoffs: ['shortlist-review'],
        evidence: ['shortlist-report'],
      },
      null,
    );
    await write('older-failure', 'run', {
      title: 'November audience refresh',
      state: 'failed',
      owner,
      attempts: 3,
      expectedAt: '2026-11-03T08:00:00Z',
      startedAt: '2026-11-03T08:05:00Z',
      step: 'Headers verified',
      error: 'Workbook timed out',
      next: 'Reconnect workbook',
      definition: 'check-domain',
    });
    for (const [id, title, expectedAt, known] of [
      ['expected', 'Next enrichment', '2026-12-16T08:00:00Z', true],
      ['missed', 'Monday qualification', '2026-12-14T06:00:00Z', true],
      ['unverified', 'Mailbox check', '2026-12-14T05:30:00Z', false],
    ])
      await write(id, 'occurrence', {
        title,
        expectedAt,
        owner,
        executor: 'company timer',
        coveredFrom: '2026-12-13T00:00:00Z',
        coveredThrough: known ? '2026-12-14T07:59:00Z' : '2026-12-13T22:00:00Z',
        next: known ? 'Check execution log' : 'Restore scheduler coverage',
      });
    await write('prior-call', 'evidence', {
      title: 'Prior call · introducer offered help',
      text: 'Nolan offered to discuss an introduction to Orchard Systems. Request still open.',
      source: 'Call report',
      occurredAt: '2026-12-01T10:00:00Z',
    });
    await write('expansion', 'signal', {
      title: 'Orchard Systems is hiring in Germany',
      text: 'Ask Nolan if the introduction he offered is still timely.',
      source: 'Zynt',
      occurredAt: at,
      evidence: ['prior-call'],
    });
    await update(tx, await get(tx, 'source-crm'), {
      state: 'incomplete',
      lastAttempt: '2026-12-14T07:59:00Z',
      gap: 'Refresh interrupted. Prior verified rows retained.',
    });
  });
  const entries = Array.from({ length: 72 }, (_, i) => ({
    id: 'entry-' + (i + 1),
    state: i < 53 ? 'finished' : i < 62 ? 'failed' : i < 70 ? 'excluded' : 'stopped',
    ...(i >= 53 && i < 62
      ? { reason: i === 53 ? 'Missing verified domain' : 'Delivery rejected' }
      : {}),
    ...(i === 53 ? { row: 'row-54', run: 'enrichment' } : {}),
  }));
  const payload = {
    campaign: 'harbor',
    execution: 'winter',
    phase: 'completion',
    total: 72,
    entries,
    partial: false,
  };
  const first = await ctx.ask('operations/campaign', payload);
  assert.equal(first.status, 200);
  assert.equal((await ctx.ask('operations/campaign', payload)).body.duplicate, true);
  const records = (await ctx.ask('day')).body.records;
  assert.equal(records.filter((r) => r.kind === 'campaign-review').length, 1);
  assert.equal(records.filter((r) => r.kind === 'work' && r.data.status === 'open').length, 3);
  assert.equal(records.find((r) => r.kind === 'campaign-review').data.enrollments, 0);
}
