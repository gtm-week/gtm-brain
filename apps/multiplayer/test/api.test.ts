import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { api, login, waitFor } from './helpers';
let jo: string, alex: string, riley: string;
const root = 'v1/companies/relay/';
if (
  process.env.DEMO_MODE !== '1' ||
  process.env.DEMO_ADMIN_DATABASE_URL !== 'postgresql://demo_owner@127.0.0.1:56530/brain_m1'
)
  throw Error('Wrong sandbox');
const db = new pg.Client({ connectionString: process.env.DEMO_ADMIN_DATABASE_URL });
before(async () => {
  await db.connect();
  assert.equal(
    (await db.query("SELECT 1 FROM brain.companies WHERE id NOT IN ('relay','verdant')")).rowCount,
    0,
    'Use a fresh component test database',
  );
  jo = await login('jo');
  alex = await login('alex');
  riley = await login('riley');
  assert.equal((await api(jo, root + 'demo/reset', {})).status, 200);
});
after(async () => db.end());
const snapshot = async (token = jo, cid = 'relay') =>
  (await api(token, `v1/companies/${cid}/snapshot`)).body;
const records = async (kind: string) =>
  (await snapshot()).records.filter((r: any) => r.kind === kind);
async function publish(cid = 'relay') {
  const p = await api(jo, `v1/companies/${cid}/publications/preview`, {});
  assert.equal(p.status, 200);
  const published = await api(jo, `v1/companies/${cid}/publications`, { previewId: p.body.id });
  assert.equal(published.status, 200);
  return published.body;
}
async function event(body: any = {}) {
  const r = await api(jo, root + 'demo/event', { accountId: 'northwind', ...body });
  assert.equal(r.status, 202);
  return r.body;
}
async function done(runId: string) {
  return waitFor(
    async () => (await records('run')).find((r: any) => r.id === runId),
    (r) => r?.data.state === 'succeeded',
  );
}
test('A1: reviewed synthetic import repeats once; no private dependency', async () => {
  const a = await api(jo, root + 'import/manifest', { manifestId: 'synthetic-share-v1' });
  const b = await api(jo, root + 'import/manifest', { manifestId: 'synthetic-share-v1' });
  assert.equal(a.body.imported, 1);
  assert.equal(b.body.imported, 0);
  assert.equal(
    (await records('evidence')).filter((r: any) => r.id === 'shared-local-note').length,
    1,
  );
  assert.equal(
    (await api(alex, root + 'import/manifest', { manifestId: 'synthetic-share-v1' })).status,
    403,
  );
});
test('A2: exact shared correction, authorship, history, comment, independent API session', async () => {
  const result = await api(alex, root + 'claims/team-count/corrections', {
    text: 'We want to try this with three teams.',
    evidenceId: 'pilot-note',
    expectedRevision: 1,
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.revision, 2);
  const shared = (await api(jo, root + 'records/team-count')).body.record;
  assert.equal(shared.revision, 2);
  assert.equal(shared.data.text, 'We want to try this with three teams.');
  assert.equal(shared.data.author, 'alex');
  await api(alex, root + 'accounts/northwind/comments', { text: 'Discuss four teams later.' });
  assert.equal(
    (await api(jo, root + 'records/team-count')).body.record.data.text,
    shared.data.text,
  );
  const versions = (await api(jo, root + 'records/team-count')).body.versions;
  assert.match(versions[1].data.text, /two teams/);
});
test('A3: concurrent corrections preserve the loser; withdrawal removes current conclusion', async () => {
  const req = { evidenceId: 'pilot-note', expectedRevision: 2 };
  const results = await Promise.all([
    api(alex, root + 'claims/team-count/corrections', { ...req, text: 'Three teams confirmed.' }),
    api(
      jo,
      root + 'claims/team-count/corrections',
      { ...req, text: 'Four teams proposed.' },
      'conflict-command',
    ),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const conflicts = await records('case');
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].data.state, 'open');
  const current = (await api(jo, root + 'records/team-count')).body.record;
  const withdrawn = await api(alex, root + 'claims/team-count/corrections', {
    text: 'Buyer requested a fresh scope discussion.',
    evidenceId: 'pilot-note',
    expectedRevision: current.revision,
    action: 'withdraw',
  });
  assert.equal(withdrawn.status, 200);
  assert.equal(withdrawn.body.data.text, null);
  assert.equal(withdrawn.body.data.state, 'withdrawn');
  assert.equal((await records('run')).length, 0);
});
test('A4: tenant, private source, role, export, cursor, and removed membership boundaries', async () => {
  for (const path of ['accounts/atlas', 'records/private-margin'])
    assert.equal((await api(alex, root + path)).status, 404);
  assert.equal((await api(alex, 'v1/companies/verdant/day')).status, 404);
  assert.equal((await api(riley, root + 'day')).status, 404);
  for (const path of ['day', 'export', 'search?q=margin']) {
    const result = await api(alex, root + path);
    assert.ok(!JSON.stringify(result.body).includes('37%'));
  }
  assert.equal((await api(alex, root + 'publications/preview', {})).status, 403);
  const s = await snapshot(jo);
  assert.equal(
    (await api(alex, root + 'changes?after=' + encodeURIComponent(s.cursor))).status,
    409,
  );
  await db.query(
    "UPDATE brain.memberships SET active=false WHERE company_id='relay' AND user_id='alex'",
  );
  assert.equal((await api(alex, root + 'day')).status, 404);
  assert.equal(
    (await api(alex, root + 'accounts/northwind/comments', { text: 'Denied' })).status,
    404,
  );
  await db.query(
    "UPDATE brain.memberships SET active=true WHERE company_id='relay' AND user_id='alex'",
  );
  const claim = (await api(alex, root + 'records/team-count')).body.record;
  const correction = {
    text: 'Restricted at source revision 2',
    evidenceId: 'pilot-note',
    expectedRevision: claim.revision,
  };
  assert.equal(
    (await api(alex, root + 'claims/team-count/corrections', correction, 'source-revoke-key'))
      .status,
    200,
  );
  const before = await snapshot(alex);
  await db.query(
    "UPDATE brain.records SET visibility='user:jo' WHERE company_id='relay' AND id='pilot-note'",
  );
  assert.equal((await api(alex, root + 'records/team-count')).status, 404);
  assert.ok(
    !JSON.stringify((await api(alex, root + 'export')).body).includes(
      'Restricted at source revision 2',
    ),
  );
  assert.equal(
    (await api(alex, root + 'claims/team-count/corrections', correction, 'source-revoke-key'))
      .status,
    404,
  );
  assert.equal(
    (await api(alex, root + 'changes?after=' + encodeURIComponent(before.cursor))).body.changed,
    true,
  );
  await db.query(
    "UPDATE brain.records SET visibility='shared' WHERE company_id='relay' AND id='pilot-note'",
  );
});
test('A5: interrupted history, live signup, out-of-order revisions and checkpoint recovery', async () => {
  assert.equal(
    (await records('coverage')).find((r: any) => r.id === 'source-history').data.state,
    'importing',
  );
  await publish();
  const oldCount = (await records('run')).length;
  const historical = await event({ historical: true, submissionId: 'past-submission' });
  assert.equal(historical.receipt.runId, null);
  assert.equal((await records('run')).length, oldCount);
  const live = await event({ submissionId: 'newer', sourceRevision: 2, score: 91 });
  await done(live.receipt.runId);
  await event({ submissionId: 'newer', sourceRevision: 1, score: 10 });
  assert.equal((await api(jo, root + 'accounts/northwind')).body.account.data.values.fit_score, 91);
  const resume = await api(jo, root + 'import/resume', {});
  assert.equal(resume.body.data.state, 'checked');
  assert.equal(resume.body.data.cursor, 2);
  const revisions = (await records('submission')).filter(
    (r: any) => r.data.submissionId === 'newer',
  );
  assert.equal(revisions.length, 2);
});
test('A6: tested immutable digest, unsupported operations, changed draft and pause', async () => {
  const d = (await records('draft'))[0];
  const changed = structuredClone(d.data.spec);
  changed.policy.qualification.minimum = 82;
  const preview = await api(jo, root + 'publications/preview', {});
  assert.equal(preview.body.data.externalEffects, 0);
  await api(jo, root + 'draft', { spec: changed, expectedRevision: d.revision });
  assert.equal((await api(jo, root + 'publications', { previewId: preview.body.id })).status, 409);
  assert.equal(
    (
      await api(jo, root + 'publications/preview', {
        spec: { ...changed, externalActions: ['send'] },
      })
    ).status,
    422,
  );
  await api(jo, root + 'publications/pause', { paused: true });
  const e = await event();
  assert.equal(e.receipt.runId, null);
  await api(jo, root + 'publications/pause', { paused: false });
  const d2 = (await records('draft'))[0];
  await api(jo, root + 'draft', { spec: d.data.spec, expectedRevision: d2.revision });
});
test('A7: duplicate verified delivery and invalid signature, one logical decision', async () => {
  const payload = { eventId: 'stable-event', submissionId: 'stable-submission' };
  const a = await event(payload);
  await done(a.receipt.runId);
  const b = await event(payload);
  assert.equal(b.receipt.runId, a.receipt.runId);
  assert.equal(b.receipt.duplicate, true);
  const n = (await records('run')).length;
  const invalid = await api(jo, root + 'demo/event', { invalidSignature: true });
  assert.equal(invalid.status, 401);
  assert.equal((await records('run')).length, n);
  assert.equal(
    (await records('run')).filter((r: any) => r.data.submission === a.receipt.submissionId).length,
    1,
  );
});
test('A8: intake commit and runtime acknowledgement crash windows recover idempotently', async () => {
  await api(jo, root + 'demo/settings', { fault: 'after-intake' });
  const e = await event({ accountId: 'orchard', score: 85 });
  assert.equal(
    (await records('run')).find((r: any) => r.id === e.receipt.runId).data.state,
    'queued',
  );
  await api(jo, root + 'demo/settings', { fault: null });
  await api(jo, root + 'demo/recover', {});
  await done(e.receipt.runId);
  await api(jo, root + 'demo/settings', { fault: 'after-start' });
  const f = await event({ accountId: 'orchard', score: 85 });
  await done(f.receipt.runId);
  await db.query('UPDATE brain.outbox SET last_attempt=NULL WHERE run_id=$1', [f.receipt.runId]);
  await api(jo, root + 'demo/settings', { fault: null });
  await api(jo, root + 'demo/recover', {});
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(
    (await records('decision')).filter((r: any) => r.data.run === f.receipt.runId).length,
    1,
  );
  assert.equal(
    (await records('work')).filter(
      (r: any) => r.account_id === 'orchard' && r.data.kind === 'contact',
    ).length,
    1,
  );
});
test('A9: distinct company mapping, substitute adapter, preserve deal and duty owner', async () => {
  await publish('verdant');
  const e = await api(jo, 'v1/companies/verdant/demo/event', {
    accountId: 'atlas',
    category: 'priority',
  });
  await waitFor(
    async () =>
      (await snapshot(jo, 'verdant')).records.find((r: any) => r.id === e.body.receipt.runId),
    (r) => r?.data.state === 'succeeded',
  );
  const v = await snapshot(jo, 'verdant');
  assert.equal(v.records.find((r: any) => r.kind === 'decision').data.branch, 'qualified');
  assert.equal(v.records.find((r: any) => r.id === 'atlas').data.dealOwner, 'jo');
  await api(jo, root + 'demo/settings', { adapter: 'fixture-alternate' });
  const a = await event({ accountId: 'orchard', score: 0 });
  await done(a.receipt.runId);
  const decision = (await records('decision')).find((r: any) => r.data.run === a.receipt.runId);
  assert.equal(decision.data.value, 88);
  assert.equal(decision.data.owner, 'alex');
  await api(jo, root + 'demo/settings', { adapter: 'fixture-score' });
  assert.equal((await api(jo, root + 'accounts/northwind')).body.account.data.stage, 'Waitlisted');
});
test('A10: missing optional review and failed source remain distinct; stale review rejected', async () => {
  const s = await snapshot();
  const mail = s.records.find((r: any) => r.id === 'source-mail');
  assert.equal(mail.data.state, 'failed');
  assert.ok(mail.data.lastSuccess);
  assert.equal(s.records.find((r: any) => r.id === 'review-today').data.state, 'missing');
  await api(jo, root + 'demo/settings', { adapter: 'fixture-unavailable' });
  const e = await event();
  await done(e.receipt.runId);
  assert.match(
    (await records('decision')).find((r: any) => r.data.run === e.receipt.runId).data.reasons[0],
    /failed/,
  );
  assert.equal(
    (
      await api(jo, root + 'review/proposal', {
        occurrenceId: 'review-today',
        inputRevision: 1,
        suggestions: [],
      })
    ).status,
    409,
  );
  await api(jo, root + 'demo/settings', { adapter: 'fixture-score' });
});
test('A11: three sends, missing number, distinct owners, no invented meeting', async () => {
  const a = (await api(alex, root + 'accounts/northwind')).body;
  assert.equal(a.account.data.phone, null);
  assert.equal(a.account.data.dealOwner, 'jo');
  assert.equal(a.records.find((r: any) => r.id === 'call-first').data.owner, 'alex');
  assert.equal(a.records.find((r: any) => r.id === 'introductions').data.recipients.length, 3);
  assert.equal(a.records.filter((r: any) => r.kind === 'booking').length, 0);
});
test('A12: attempt, reached, one Friday callback, exact wording, per-user preferences', async () => {
  let w = (await records('work')).find((r: any) => r.id === 'call-first');
  const attempt = await api(
    alex,
    root + 'work/call-first/outcomes',
    { kind: 'attempt', text: 'No answer. Left no message.', expectedRevision: w.revision },
    'attempt-1',
  );
  assert.equal(attempt.status, 200);
  w = attempt.body.work;
  const payload = {
    kind: 'reached',
    text: 'Reached Sam. Please call back Friday at 10.',
    callbackAt: '2026-12-18T09:00:00.000Z',
    expectedRevision: w.revision,
  };
  const reached = await api(alex, root + 'work/call-first/outcomes', payload, 'reached-1');
  assert.equal(reached.status, 200);
  assert.equal(
    (await api(alex, root + 'work/call-first/outcomes', payload, 'reached-1')).body.callback.id,
    reached.body.callback.id,
  );
  assert.equal((await records('work')).filter((r: any) => r.data.kind === 'callback').length, 1);
  assert.equal(
    (await records('work')).find((r: any) => r.id === 'feedback-first').data.status,
    'open',
  );
  await api(alex, root + 'preferences/northwind', { action: 'keep' });
  assert.ok((await snapshot(alex)).records.some((r: any) => r.id === 'pref-alex-northwind'));
  assert.ok(!(await snapshot(jo)).records.some((r: any) => r.id === 'pref-alex-northwind'));
  assert.equal(
    (await api(jo, root + 'records/' + reached.body.outcome.id)).body.record.data.text,
    payload.text,
  );
});
test('A13: overdue escalation once, feedback proof closes exactly owed work, CRM stays open', async () => {
  await api(jo, root + 'demo/clock', { at: '2026-12-18T09:15:00.000Z' });
  await api(jo, root + 'demo/recover', {});
  await api(jo, root + 'demo/recover', {});
  const callback = (await records('work')).find((r: any) => r.data.kind === 'callback');
  const escalations = (await records('escalation')).filter((r: any) => r.data.work === callback.id);
  assert.equal(escalations.length, 1);
  assert.equal(escalations[0].data.fallback, 'jo');
  const bad = await api(alex, root + `work/${callback.id}/outcomes`, {
    kind: 'feedback',
    text: 'Good feedback',
    expectedRevision: callback.revision,
    evidenceId: 'introductions',
  });
  assert.equal(bad.status, 422);
  const proof = await api(jo, root + 'demo/feedback', { accountId: 'northwind' });
  const closed = await api(alex, root + `work/${callback.id}/outcomes`, {
    kind: 'feedback',
    text: 'Acorn and Coast were useful.',
    expectedRevision: callback.revision,
    evidenceId: proof.body.id,
  });
  assert.equal(closed.status, 200);
  const ws = await records('work');
  assert.equal(ws.find((r: any) => r.id === 'feedback-first').data.status, 'fulfilled');
  assert.equal(ws.find((r: any) => r.id === 'crm-task').data.status, 'open');
  const confirmed = await api(jo, root + 'demo/crm-confirm', {});
  assert.equal(confirmed.body.data.crmStatus, 'closed');
});
test('decision table through signed webhook, Postgres and Workflow SDK', async () => {
  await api(jo, root + 'demo/reset', {});
  await publish();
  const table: [string, any, string][] = [
    ['default', {}, 'qualified'],
    ['max-age', { observedAt: '2026-12-07T08:00:00.000Z' }, 'qualified'],
    ['zero', { score: 0 }, 'outsideCriteria'],
    ['79', { score: 79 }, 'outsideCriteria'],
    ['missing', { missingScore: true }, 'uncertain'],
    ['101', { score: 101 }, 'uncertain'],
    ['stale', { observedAt: '2026-12-07T07:59:59.000Z' }, 'uncertain'],
    ['future', { observedAt: '2026-12-14T08:00:01.000Z' }, 'uncertain'],
    ['ambiguous', { ambiguous: true, score: 99 }, 'uncertain'],
    ['booked', { missingScore: true, booked: true }, 'confirmedBooking'],
    ['same-offer', { missingScore: true, sameOffer: true }, 'uncertain'],
    ['other-offer', {}, 'qualified'],
  ];
  for (const [name, input, branch] of table) {
    await api(jo, root + 'demo/source-scenario', {
      accountId: 'northwind',
      booked: !!input.booked,
      sameOffer: !!input.sameOffer,
    });
    const e = await event({ ...input, submissionId: 'table-' + name, eventId: 'table-' + name });
    await done(e.receipt.runId);
    const decision = (await records('decision')).find((r: any) => r.data.run === e.receipt.runId);
    assert.equal(decision.data.branch, branch, name);
    if (input.sameOffer) {
      assert.equal(decision.data.blocks.length, 1);
      const block = (await records('work')).find((r: any) => r.data.kind === 'stop-review');
      assert.equal(block.data.localBlock, true);
      assert.match(block.data.reason, /unverified/);
    }
    if (input.ambiguous) assert.equal(decision.account_id, null);
    if (input.booked) assert.equal(decision.data.booking, 'calendar-northwind-1');
  }
  assert.equal(
    (await records('work')).filter(
      (r: any) => r.account_id === 'northwind' && r.data.kind === 'contact',
    ).length,
    1,
  );
  const count = (await records('run')).length;
  await event({ historical: true, submissionId: 'table-history' });
  assert.equal((await records('run')).length, count);
  const duplicate = await event({
    submissionId: 'table-other-offer',
    eventId: 'table-other-offer',
  });
  assert.equal(duplicate.receipt.duplicate, true);
  const alternateDelivery = await event({
    submissionId: 'table-other-offer',
    eventId: 'table-other-offer-redelivery',
  });
  assert.equal(alternateDelivery.receipt.runId, duplicate.receipt.runId);
});
test('grant revocation after receipt refuses dispatch; explicit resume revalidates', async () => {
  await api(jo, root + 'demo/settings', { fault: 'after-intake' });
  const e = await event({ accountId: 'orchard' });
  await api(jo, root + 'demo/settings', { fault: null, revokeGrant: true });
  await api(jo, root + 'demo/recover', {});
  await waitFor(
    async () => (await records('run')).find((r: any) => r.id === e.receipt.runId),
    (r) => r?.data.state === 'waiting',
  );
  assert.ok(!(await records('decision')).some((r: any) => r.data.run === e.receipt.runId));
  await api(jo, root + 'demo/settings', { revokeGrant: false });
  await api(jo, root + 'publications/pause', { paused: false });
  await api(jo, root + 'demo/recover', {});
  await done(e.receipt.runId);
});
test('B1-B5: concurrent hosts, late confirmation, isolated text retrieval and retention', async () => {
  await api(jo, root + 'demo/reset', {});
  const booking = {
    occurrence: 'slot',
    sourceRevision: 1,
    account: 'northwind',
    host: 'alex',
    origin: 'inbound',
    status: 'confirmed',
    start: '2026-12-14T08:12:00Z',
  };
  const book = (x: any) => api(jo, root + 'operations/booking', { ...booking, ...x });
  const results = await Promise.all(
    ['inbound', 'direct', 'outbound', 'direct'].map((origin, i) =>
      book({ occurrence: 'slot' + i, origin }),
    ),
  );
  assert.deepEqual(
    results.map((x) => x.status),
    [200, 200, 200, 200],
  );
  const occurrence = 'slot0';
  assert.equal((await book({ occurrence })).body.duplicate, true);
  assert.equal((await snapshot(alex)).briefs.length, 4);
  assert.equal((await snapshot()).briefs.length, 0);
  const segments = [
    [0, 'Host', 'What matters?'],
    [2, 'Guest', 'Review terms.'],
  ];
  const capture = { occurrence, sourceRevision: 1, expected: 2, segments };
  assert.equal(
    (await api(jo, root + 'operations/capture', { ...capture, expected: 3 })).status,
    422,
  );
  assert.equal((await api(jo, root + 'operations/capture', capture)).status, 200);
  const path = root + 'archive/appointment:slot0';
  assert.deepEqual((await api(alex, path)).body.segments, segments);
  assert.equal((await api(riley, path)).status, 404);
  await book({ occurrence, sourceRevision: 2, host: 'jo', start: '2026-12-14T10:00:00Z' });
  assert.equal((await api(alex, path)).status, 404);
  assert.equal((await api(jo, path)).status, 404);
  assert.equal((await snapshot(alex)).briefs.length, 3);
  assert.equal((await snapshot()).briefs.length, 1);
  await book({ occurrence, sourceRevision: 3, status: 'cancelled' });
  assert.equal((await book({ occurrence })).body.obsolete, true);
  assert.equal((await snapshot()).briefs.length, 0);
  await api(jo, root + 'operations/revoke', { occurrence, sourceRevision: 3 });
  assert.equal((await api(jo, path)).status, 404);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM brain.call_archive')).rows[0].n, 0);
});
test('C2: separate capacity and completion reviews, partial pages and duplicate delivery', async () => {
  const entries = Array.from({ length: 20 }, (_, i) => ({
    id: 'entry-' + i,
    state: i < 14 ? 'finished' : i < 17 ? 'failed' : i < 19 ? 'excluded' : 'stopped',
  }));
  const send = (phase: string, partial = false) =>
    api(jo, root + 'operations/campaign', {
      campaign: 'campaign-1',
      execution: 'cycle',
      phase,
      entries,
      total: 20,
      partial,
    });
  assert.equal((await send('capacity')).status, 200);
  assert.equal((await send('completion', true)).body.partial, true);
  assert.deepEqual((await send('completion')).body.counts, {
    finished: 14,
    failed: 3,
    excluded: 2,
    stopped: 1,
    pending: 0,
  });
  assert.equal((await send('completion')).body.duplicate, true);
  assert.equal((await records('campaign-review')).length, 2);
});
test('Desk actions respect the workflow handoff, current grant, revision and historical boundary', async () => {
  await publish();
  const live = await event({ submissionId: 'desk-handoff', accountId: 'orchard', score: 85 });
  const run = await done(live.receipt.runId);
  const target = run.data.submission;
  const assigned = (await records('work')).find(
    (w: any) => run.data.handoffs.includes(w.id) && w.data.kind === 'contact',
  );
  assert.equal(assigned.data.owner, 'alex');
  const booking = {
    target,
    revision: 0,
    action: 'book',
    start: '2026-12-17T10:00:00Z',
    proof: 'Confirmed by the buyer',
  };
  const path = root + 'desk';
  assert.equal((await api(alex, path, { ...booking, url: 'https://outside.invalid' })).status, 422);
  const saved = await api(jo, path, booking, 'first-booking');
  assert.equal(saved.status, 200);
  const row = async () => (await records('preparation')).find((p: any) => p.id === saved.body.id);
  assert.equal((await row()).data.owner, 'alex');
  assert.equal((await row()).data.evidence.includes(assigned.id), true);
  assert.equal((await api(jo, path, booking, 'first-booking')).body.id, saved.body.id);
  assert.equal((await api(jo, path, booking)).status, 409);
  assert.equal(
    (
      await api(alex, path, {
        target,
        revision: 1,
        action: 'notes',
        attendance: 'attended',
        text: 'Too early',
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await api(alex, path, {
        target,
        revision: 1,
        action: 'prepare',
        text: 'Review the last request',
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api(alex, path, {
        target,
        revision: 2,
        action: 'notes',
        attendance: 'attended',
        text: 'Before appointment',
      })
    ).status,
    422,
  );
  assert.equal((await row()).data.events.length, 2);
  await event({ historical: true, submissionId: 'desk-history' });
  const historical = (await records('submission')).find(
    (s: any) => s.data.submissionId === 'desk-history',
  );
  assert.equal(
    (await api(jo, path, { target: historical.id, revision: 0, action: 'assign', owner: 'jo' }))
      .status,
    422,
  );
  const grant = (users: string[]) =>
    db.query(
      "UPDATE brain.companies SET settings=jsonb_set(settings,'{deskWriters}',$1::jsonb) WHERE id='relay'",
      [JSON.stringify(users)],
    );
  try {
    await grant(['alex']);
    assert.equal((await api(jo, path, booking, 'first-booking')).status, 403);
  } finally {
    await grant(['jo', 'alex']);
  }
});

test('D1-D5. No publication can activate an unverified external action or invent delivery', async () => {
  const d = (await records('draft'))[0];
  const before = await snapshot();
  const external = ['crm.assign', 'invite.send', 'campaign.stop', 'mail.send', 'campaign.enroll'];
  for (const action of external) {
    const attempt = () =>
      api(jo, root + 'publications/preview', {
        spec: { ...d.data.spec, externalActions: [action] },
      });
    assert.equal((await attempt()).status, 422, action);
    assert.equal((await attempt()).status, 422, action);
  }
  const after = await snapshot();
  assert.equal(after.company.settings.activePublication, before.company.settings.activePublication);
  const effects = (rows: any[]) =>
    rows
      .filter((r) =>
        ['account', 'publication', 'preview', 'sent', 'invitation', 'enrollment'].includes(r.kind),
      )
      .map((r) => [r.id, r.revision])
      .sort();
  assert.deepEqual(effects(after.records), effects(before.records));
  for (const row of after.records.filter((r: any) => r.kind === 'campaign-review'))
    assert.equal(row.data.enrollments, 0);
});
