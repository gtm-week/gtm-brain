import test from 'node:test';
import assert from 'node:assert/strict';
import { tableRows, visibleRows } from '../ui/records.mjs';
const a = {
  kind: 'account',
  id: 'a',
  data: {
    name: 'Example',
    email: 'contact@example.test',
    source: 'crm-1',
    values: { fit_score: 97 },
  },
};
const evidence = (id: string, data: object) => ({ kind: 'evidence', id, account_id: 'a', data });
const attio = evidence('company', { source: 'Attio', sourceId: 'crm-1', domain: 'example.test' });
const row = (score: number, other: object = {}) =>
  evidence('clay-' + score, {
    source: 'Clay',
    row: score,
    matchedBy: ['example.test'],
    answers: { Final_Company_Score: score, 'Employee count': 50, Industry: 'Design' },
    ...other,
  });
const filter = (rows: any[], params: object) => visibleRows(rows, params, '', 'fit', -1);

test('Clay fit and every field require a verified match. Hold candidates and mismatches, including after loss of Attio evidence', () => {
  for (const records of [
    [a, row(10)],
    [a, attio, row(1, { candidate: true })],
    [a, attio, row(1, { matchedBy: ['other.test'] })],
    [a, attio, row(1, { review: true })],
  ]) {
    const [r] = tableRows(records, true);
    assert.equal(r.fit, null);
    assert.equal(r.coverage, 0);
    assert.equal(r.held, 1);
    assert.deepEqual(r.fieldRows.Industry, []);
  }
  const [r] = tableRows([a, attio, row(117), row(82, { review: true })], true);
  assert.equal(r.fit, 117);
  assert.equal(r.coverage, 2);
  assert.deepEqual(r.missing, ['HQ country', 'Annual revenue']);
  assert.deepEqual(
    r.fieldRows['Company size'].map((x: any) => x.id),
    ['clay-117'],
  );
  assert.equal(
    filter([r], { score: 'Above 100', missing: 'HQ country', issue: 'Withheld rows' }).length,
    1,
  );
  assert.equal(tableRows([a, attio, row(0)], true)[0].fit, 0);
  const [conflict] = tableRows([a, attio, row(12), row(15)], true);
  assert.equal(conflict.fit, null);
  assert.equal(conflict.disputed, true);
});

test('Do not promote a referral to a signal about the introducer or use CRM as a Clay score', () => {
  const referral = {
    kind: 'signal',
    id: 'signal',
    account_id: 'a',
    data: { subjectAccount: 'b', source: 'ZYNT', title: 'Expansion' },
  };
  const [r] = tableRows([a, attio, referral], true);
  assert.equal(r.latest, null);
  assert.equal(r.linked[0].id, 'signal');
  assert.equal(r.fit, null);
  const scored = tableRows([a, attio, row(0)], true)[0];
  for (const dir of [-1, 1]) assert.equal(visibleRows([r, scored], {}, '', 'fit', dir)[0].fit, 0);
});

test('Campaign metrics use the most recent matching provider observation. Unknown, zero and workflow counts stay separate', () => {
  const c = {
    kind: 'campaign',
    id: 'campaign',
    account_id: 'a',
    data: { source: 'HeyReach', name: 'Campaign', counts: { finished: 20 } },
  };
  const stats = (source: string, day: string, metrics: object) =>
    evidence(day, { campaign: c.id, source, occurredAt: '2026-12-' + day + 'T00:00:00Z', metrics });
  const [r] = tableRows(
    [
      a,
      c,
      stats('HeyReach', '08', { pending: 7, messages: 20 }),
      stats('HeyReach', '11', { pending: 0, booked: -1 }),
      stats('Other', '12', { messages: 50 }),
    ],
    false,
  );
  assert.equal(r.pending, 0);
  assert.equal(r.messages, null);
  assert.equal(r.booked, null);
  assert.equal(r.contacted, null);
  assert.equal(r.run, undefined);
  assert.equal(filter([r], { provider: 'Other' }).length, 0);
  assert.equal(visibleRows([r], {}, 'example', 'name', 1).length, 1);
});
