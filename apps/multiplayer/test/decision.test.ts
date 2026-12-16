import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testDatabase } from './database';
import type { Actor, Tx } from '../lib/db';
import { samplePublication } from '../lib/policy';

process.env.DEMO_MODE = '1';
const { admin, db } = await testDatabase();
const { intake, signature, verifySignature } = await import('../lib/intake');
const { claimRun, readDecision, finishRun, sweep } = await import('../lib/engine');
const { authorizeMutation, mutate } = await import('../lib/commands');

const time = '2026-12-14T08:00:00.000Z';
const tomorrow = '2026-12-15T08:00:00.000Z';
const rep = { id: 'casey', name: 'Casey', role: 'rep' };
const engineer = { id: 'jo', name: 'Jo', role: 'engineer' };
const spec = structuredClone(samplePublication);
spec.policy.offer = 'workshop';
let cid: string;
const as = <T>(actor: Actor, fn: (tx: Tx) => Promise<T>) => db.transaction(cid, actor.id, fn);
const command = (actor: Actor, operation: string, body: unknown, key: string = randomUUID()) =>
  as(actor, async (tx) => {
    await authorizeMutation(tx, actor, operation, body);
    return (
      await db.command(tx, actor, key, { operation, body }, () =>
        mutate(tx, actor, operation, body),
      )
    ).body;
  });
const get = (id: string) => as(engineer, (tx) => db.get(tx, id));
const rows = (kind: string) => as(engineer, (tx) => db.list(tx, kind));
const deliver = (submissionId: string, changes = {}) =>
  intake(
    'form-' + cid,
    JSON.stringify({
      eventId: randomUUID(),
      submissionId,
      sourceRevision: 1,
      formVersion: 'v1',
      offer: 'workshop',
      occurredAt: time,
      accountId: 'northwind',
      identity: 'verified',
      answers: {},
      values: { fit_score: 90 },
      observedAt: time,
      ...changes,
    }),
  );
async function finish(runId: string) {
  const claim = await claimRun(cid, runId, randomUUID());
  assert.ok(claim);
  const done = await finishRun(cid, runId, claim, await readDecision(cid, runId));
  assert.equal(done.state, 'succeeded');
  assert.ok(done.decision);
  return (await get(done.decision)).data;
}
const outcome = (id: string, body: object, key?: string) =>
  command(rep, 'work/' + id + '/outcomes', { expectedRevision: 1, ...body }, key);
const clock = (at: string) => command(engineer, 'demo/clock', { at });
beforeEach(async () => {
  cid = 'test-' + randomUUID();
  await admin.query("INSERT INTO brain.companies VALUES($1,'Workshop','UTC',$2,$3)", [
    cid,
    time,
    {
      cutover: time,
      epoch: randomUUID(),
      dutyOwner: rep.id,
      fallbackOwner: engineer.id,
      outcomeWriters: [rep.id],
      deskWriters: [rep.id, engineer.id],
      grants: spec.requiredCapabilities,
    },
  ]);
  for (const actor of [rep, engineer, { id: 'worker', name: 'Worker', role: 'worker' }]) {
    await admin.query('INSERT INTO brain.identities VALUES($1,$2) ON CONFLICT DO NOTHING', [
      actor.id,
      actor.name,
    ]);
    await admin.query('INSERT INTO brain.memberships(company_id,user_id,role) VALUES($1,$2,$3)', [
      cid,
      actor.id,
      actor.role,
    ]);
  }
  await as(engineer, async (tx) => {
    await db.put(tx, {
      id: 'northwind',
      kind: 'account',
      data: { identity: 'verified', owner: rep.id, cycle: 'one' },
    });
    await db.put(tx, { id: 'connection', kind: 'connection', data: { webhook: 'form-' + cid } });
    await db.put(tx, { id: 'draft', kind: 'draft', data: { spec } });
    await db.put(tx, {
      id: 'pitch',
      kind: 'campaign',
      account: 'northwind',
      data: { offer: 'workshop', active: true },
    });
  });
  const preview = await command(engineer, 'publications/preview', {});
  await command(engineer, 'publications', { previewId: preview.id });
});

test('A4. A signed delivery cannot be redirected to another company', () => {
  process.env.DEMO_WEBHOOK_SECRET = randomUUID();
  const body = JSON.stringify({ accountId: 'northwind' });
  const stamp = String(Date.now());
  const connection = 'form-' + cid;
  const signed = signature(body, stamp, connection);
  verifySignature(body, stamp, signed, connection);
  assert.throws(() => verifySignature(body, stamp, signed, 'form-elsewhere'), { status: 401 });
});

test('A5. History and quarantine retain the source without changing live evidence or permitting assignment', async () => {
  const live = await deliver('live');
  const account = await get('northwind');
  for (const [mode, occurredAt] of [
    ['history', '2026-12-01T08:00:00Z'],
    ['quarantined', tomorrow],
  ]) {
    const receipt = await deliver(mode, {
      occurredAt,
      observedAt: occurredAt,
      values: { fit_score: 20 },
    });
    assert.equal(receipt.mode, mode);
    assert.equal(receipt.runId, null);
    assert.equal((await get(receipt.submissionId)).data.original.values.fit_score, 20);
    assert.deepEqual(await get('northwind'), account);
    await assert.rejects(
      command(engineer, 'desk', {
        action: 'assign',
        target: receipt.submissionId,
        revision: 0,
        owner: rep.id,
      }),
      { status: 422 },
    );
  }
  assert.equal((await finish(live.runId)).value, 90);
  await clock(tomorrow);
  const retry = await deliver('quarantined', {
    occurredAt: tomorrow,
    observedAt: tomorrow,
    values: { fit_score: 20 },
  });
  assert.equal(retry.mode, 'quarantined');
  assert.equal(retry.runId, null);
  const next = await deliver('tomorrow', {
    occurredAt: tomorrow,
    observedAt: tomorrow,
    values: { fit_score: 89 },
  });
  assert.equal(next.mode, 'live');
  assert.equal((await finish(next.runId)).evaluatedAt, tomorrow);
  await deliver('late', { values: { fit_score: 30 } });
  assert.equal((await get('northwind')).data.values.fit_score, 89);
  const future = await deliver('future-score', {
    occurredAt: tomorrow,
    observedAt: '2026-12-16T08:00:00Z',
  });
  assert.equal((await finish(future.runId)).branch, 'uncertain');
  assert.equal((await get('northwind')).data.latestSubmission, next.submissionId);
  const missing = await deliver('reuse-score', { occurredAt: tomorrow, values: undefined });
  const decision = await finish(missing.runId);
  assert.equal(decision.value, 89);
  assert.deepEqual(decision.evidence, [missing.submissionId, next.submissionId]);
});

test('A5. A form cannot resolve an ambiguous account by supplying its ID', async () => {
  const account = await get('northwind');
  await as(engineer, (tx) => db.update(tx, account, { identity: 'ambiguous' }));
  const request = await deliver('uncertain');
  assert.equal((await get(request.submissionId)).account_id, null);
  assert.equal((await get('northwind')).data.latestSubmission, undefined);
  const decision = await finish(request.runId);
  assert.equal(decision.branch, 'uncertain');
  assert.deepEqual(decision.blocks, []);
});

test('A5. A changed source invalidates the worker snapshot and the decision cites the revision it used', async () => {
  const { runId } = await deliver('request');
  const claim = await claimRun(cid, runId, 'initial');
  assert.ok(claim);
  const basis = await readDecision(cid, runId);
  const correction = await deliver('request', { sourceRevision: 3, values: { fit_score: 30 } });
  assert.equal((await finishRun(cid, runId, claim, basis)).state, 'reconcile');
  await deliver('request', { sourceRevision: 2, values: { fit_score: 99 } });
  const decision = await finish(runId);
  assert.equal(decision.submission, correction.submissionId);
  assert.ok(decision.evidence.includes(correction.submissionId));
  assert.equal(decision.value, 30);
  assert.equal((await get('northwind')).data.latestSubmission, correction.submissionId);
  assert.equal((await rows('submission')).length, 3);
});

test('A6. Edits require the active draft revision and previews show the actual sample input', async () => {
  const edited = structuredClone(spec);
  edited.policy.qualification.minimum = 90;
  await assert.rejects(command(engineer, 'draft', { spec: edited }), { status: 422 });
  const draft = await get('draft');
  const edit = { spec: edited, expectedRevision: draft.revision };
  await command(engineer, 'draft', edit);
  await assert.rejects(command(engineer, 'draft', edit), { status: 409 });
  const preview = await command(engineer, 'publications/preview', {});
  const example = preview.data.cases[0];
  assert.equal(example.name, 'Score 85');
  assert.equal(example.decision.branch, 'outsideCriteria');
  const publish = () => command(engineer, 'publications', { previewId: preview.id });
  const publishers = await Promise.allSettled([publish(), publish()]);
  assert.equal(publishers.filter((p) => p.status === 'fulfilled').length, 1);
  assert.equal(publishers.find((p) => p.status === 'rejected')?.reason.status, 409);
  await command(engineer, 'publications/pause', { paused: true });
  assert.equal((await deliver('paused')).runId, null);
  await command(engineer, 'publications/pause', { paused: false });
  assert.equal((await deliver('paused')).runId, null);
});

test('A7. Concurrent requests reuse one open contact and one stop review for the actual offer', async () => {
  await as(engineer, (tx) =>
    db.put(tx, {
      id: 'second-pitch',
      kind: 'campaign',
      account: 'northwind',
      data: { offer: 'workshop', active: true },
    }),
  );
  const requests = await Promise.all(['one', 'two'].map((name) => deliver(name)));
  const decisions = await Promise.all(requests.map((r) => finish(r.runId)));
  const work = await rows('work');
  const stops = work.filter((w) => w.data.kind === 'stop-review');
  assert.deepEqual(
    stops.map((w) => w.business_key),
    ['stop:northwind:workshop'],
  );
  assert.ok(
    stops[0].data.evidence.includes('pitch') && stops[0].data.evidence.includes('second-pitch'),
  );
  const calls = work.filter((w) => w.data.kind === 'contact');
  assert.equal(calls.length, 1);
  for (const d of decisions) assert.deepEqual(d.handoffs, [calls[0].id, stops[0].id]);
});

test('A8. An expired worker cannot commit, even before a recovery sweep', async () => {
  const { runId } = await deliver('request');
  const claim = await claimRun(cid, runId, 'expired');
  assert.ok(claim);
  const basis = await readDecision(cid, runId);
  await as(engineer, async (tx) =>
    db.update(tx, await db.get(tx, runId), { leaseUntil: '2000-01-01T00:00:00Z' }),
  );
  assert.equal((await finishRun(cid, runId, claim, basis)).state, 'stale');
  await sweep(cid);
  await finish(runId);
  assert.equal((await rows('decision')).length, 1);
});

test('A8. An acknowledged run that nobody claimed is dispatched again after 30 seconds', async () => {
  const { runId } = await deliver('request');
  await admin.query(
    "UPDATE brain.outbox SET acknowledged=true,last_attempt=now()-interval '31 seconds' WHERE company_id=$1 AND run_id=$2",
    [cid, runId],
  );
  await sweep(cid);
  const row = await admin.query(
    'SELECT acknowledged FROM brain.outbox WHERE company_id=$1 AND run_id=$2',
    [cid, runId],
  );
  assert.equal(row.rows[0].acknowledged, false);
  await finish(runId);
  assert.equal((await rows('decision')).length, 1);
});

test('A9. An active assignee keeps the handoff and a departed assignee returns it to duty', async () => {
  const first = await finish((await deliver('first')).runId);
  const work = await get(first.handoffs[0]);
  await admin.query("INSERT INTO brain.identities VALUES('riley','Riley') ON CONFLICT DO NOTHING");
  await admin.query(
    "INSERT INTO brain.memberships(company_id,user_id,role) VALUES($1,'riley','rep')",
    [cid],
  );
  await admin.query(
    "UPDATE brain.companies SET settings=jsonb_set(settings,'{outcomeWriters}',$1::jsonb) WHERE id=$2",
    [JSON.stringify([rep.id, 'riley']), cid],
  );
  await as(engineer, (tx) => db.update(tx, work, { owner: 'riley' }));
  const next = await finish((await deliver('second')).runId);
  assert.equal(next.owner, 'riley');
  await assert.rejects(outcome(work.id, { kind: 'reached', text: 'Not assigned' }), {
    status: 403,
  });
  await admin.query(
    "UPDATE brain.memberships SET active=false WHERE company_id=$1 AND user_id='riley'",
    [cid],
  );
  const reassigned = await finish((await deliver('third')).runId);
  assert.equal(reassigned.owner, rep.id);
  assert.equal((await get(work.id)).data.owner, rep.id);
  assert.equal((await get('northwind')).data.owner, rep.id);
});

test('A12. A reached report alone closes contact with no invented work', async () => {
  const first = await finish((await deliver('call')).runId);
  const text = 'Reached Nolan. No further call requested.';
  const report = await outcome(first.handoffs[0], { kind: 'reached', text });
  assert.equal(report.work.data.status, 'fulfilled');
  assert.equal(report.outcome.data.text, text);
  assert.equal(report.callback, null);
  assert.equal(
    (await rows('work')).some((w) => w.data.kind === 'callback'),
    false,
  );
});

test('A12. Nolan can request another call or end the conversation without a callback', async () => {
  const first = await finish((await deliver('call')).runId);
  const reached = {
    kind: 'reached',
    text: 'Call back tomorrow.',
    callbackAt: tomorrow,
    timeZone: 'Europe/Vienna',
  };
  const initial = await outcome(first.handoffs[0], reached);
  await clock(tomorrow);
  const again = { ...reached, text: 'Call in an hour.', callbackAt: '2026-12-15T09:00:00Z' };
  const repeat = await outcome(initial.callback.id, again, 'response-lost');
  assert.equal(
    (await outcome(initial.callback.id, again, 'response-lost')).callback.id,
    repeat.callback.id,
  );
  const next = await finish(
    (await deliver('second', { occurredAt: tomorrow, observedAt: tomorrow })).runId,
  );
  assert.ok(next.handoffs.includes(repeat.callback.id));
  assert.equal(next.nextCheck, repeat.callback.data.dueAt);
  await clock(again.callbackAt);
  const final = await outcome(repeat.callback.id, {
    kind: 'reached',
    text: 'No more calls requested.',
  });
  assert.equal(final.callback, null);
  assert.equal(final.work.data.status, 'fulfilled');
  const closed = await finish(
    (await deliver('third', { occurredAt: tomorrow, observedAt: tomorrow })).runId,
  );
  assert.ok(closed.terminalReason);
  assert.equal((await rows('work')).filter((w) => w.data.kind === 'callback').length, 2);
});

test('A13. Feedback proof settles only the named promise, even with multiple promises on one account', async () => {
  await as(engineer, async (tx) => {
    for (const id of ['one', 'two'])
      await db.put(tx, {
        id,
        kind: 'work',
        account: 'northwind',
        data: { kind: 'feedback', owner: rep.id, status: 'open' },
      });
    await db.put(tx, {
      id: 'proof',
      kind: 'evidence',
      account: 'northwind',
      data: { purpose: 'feedback', verification: 'verified fixture' },
    });
  });
  const report = {
    kind: 'feedback',
    evidenceId: 'proof',
    text: 'The first three introductions helped.',
  };
  await outcome('one', report);
  assert.equal((await get('one')).data.status, 'fulfilled');
  assert.equal((await get('two')).data.status, 'open');
  await assert.rejects(outcome('two', report), { status: 422 });
});

test('A13. A callback closes only its linked feedback when the proof agrees', async () => {
  await as(engineer, async (tx) => {
    for (const [id, kind] of [
      ['call', 'contact'],
      ['feedback-first', 'feedback'],
      ['second', 'feedback'],
      ['crm', 'crm-confirmation'],
    ])
      await db.put(tx, {
        id,
        kind: 'work',
        account: 'northwind',
        data: {
          kind,
          owner: rep.id,
          fallback: engineer.id,
          status: 'open',
          ...(kind === 'contact' ? { feedbackWork: 'feedback-first' } : {}),
        },
      });
  });
  const reached = await outcome('call', {
    kind: 'reached',
    text: 'Call back tomorrow.',
    callbackAt: tomorrow,
  });
  await clock('2026-12-15T08:30:00Z');
  await Promise.all([sweep(cid), sweep(cid)]);
  assert.equal(
    (await rows('escalation')).filter((e) => e.data.work === reached.callback.id).length,
    1,
  );
  const proof = await command(engineer, 'demo/feedback', { accountId: 'northwind' });
  const report = { kind: 'feedback', evidenceId: proof.id, text: 'Acorn and Coast helped.' };
  await assert.rejects(outcome('second', report), { status: 422 });
  await outcome(reached.callback.id, report);
  assert.equal((await get(reached.callback.id)).data.status, 'fulfilled');
  assert.equal((await get('feedback-first')).data.status, 'fulfilled');
  for (const id of ['second', 'crm']) assert.equal((await get(id)).data.status, 'open');
});

test('C2. Order changes do not create a second campaign completion or hide changed entries', async () => {
  const entries = [
    { id: 'a', state: 'finished' },
    { id: 'b', state: 'failed' },
  ];
  const send = () =>
    command(engineer, 'operations/campaign', {
      campaign: 'pitch',
      execution: 'week',
      phase: 'completion',
      total: 2,
      partial: false,
      entries,
    });
  const initial = await send();
  entries.reverse();
  assert.deepEqual(await send(), { id: initial.id, duplicate: true });
  entries[0].state = 'finished';
  await assert.rejects(send(), { status: 409 });
  assert.equal((await rows('campaign-review')).length, 1);
});
