import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluate,
  samplePublication,
  validatePublication,
  type DecisionInput,
} from '../lib/policy';
const at = '2026-12-14T08:00:00.000Z';
const base: DecisionInput = {
  identity: 'verified',
  offer: 'community',
  mode: 'live',
  values: { fit_score: 80 },
  observedAt: '2026-12-14T07:00:00.000Z',
};
const cases: [string, Partial<DecisionInput>, string, string?][] = [
  ['Default', {}, 'qualified'],
  ['Inclusive 168h', { observedAt: '2026-12-07T08:00:00.000Z' }, 'qualified'],
  ['Score zero', { values: { fit_score: 0 } }, 'outsideCriteria', '0'],
  ['Score 79', { values: { fit_score: 79 } }, 'outsideCriteria', '79'],
  ['Missing', { values: {} }, 'uncertain', 'Missing'],
  ['Score 101', { values: { fit_score: 101 } }, 'uncertain', 'range'],
  ['Stale', { observedAt: '2026-12-07T07:59:59.000Z' }, 'uncertain', 'older'],
  ['Future', { observedAt: '2026-12-14T08:00:01.000Z' }, 'uncertain', 'future'],
  ['Ambiguous 99', { identity: 'ambiguous', values: { fit_score: 99 } }, 'uncertain', 'ambiguous'],
  [
    'Booked without score',
    {
      values: {},
      booking: {
        id: 'booking-1',
        offer: 'community',
        confirmed: true,
        startsAt: '2026-12-15T10:00:00.000Z',
      },
    },
    'confirmedBooking',
  ],
  ['Historical', { mode: 'history' }, 'history'],
  ['Failed provider', { readFailed: true }, 'uncertain', 'failed'],
];
for (const [name, override, branch, reason] of cases)
  test(`decision table: ${name}`, () => {
    const r = evaluate(samplePublication, { ...base, ...override }, at);
    assert.equal(r.branch, branch);
    if (reason) assert.match(r.reasons.join(' '), new RegExp(reason));
  });
test('same-offer block is independent of missing score; other offer only flags', () => {
  const r = evaluate(
    samplePublication,
    {
      ...base,
      values: {},
      campaigns: [
        { id: 'same', offer: 'community', active: true },
        { id: 'other', offer: 'different', active: true },
      ],
    },
    at,
  );
  assert.equal(r.branch, 'uncertain');
  assert.deepEqual(r.blocks, ['same']);
  assert.deepEqual(r.flags, ['other']);
});
test('category policy uses the same handler', () => {
  const p = structuredClone(samplePublication) as any;
  p.policy.qualification = {
    kind: 'category',
    field: 'segment',
    acceptedValues: ['priority'],
    maxAgeHours: 168,
  };
  assert.equal(evaluate(p, { ...base, values: { segment: 'priority' } }, at).branch, 'qualified');
  assert.equal(
    evaluate(p, { ...base, values: { segment: 'nurture' } }, at).branch,
    'outsideCriteria',
  );
  assert.deepEqual(validatePublication(p), []);
});
test('unsupported writes and missing fallback are rejected', () => {
  const p = structuredClone(samplePublication) as any;
  p.externalActions = ['send'];
  assert.ok(validatePublication(p).length);
  p.externalActions = [];
  delete p.policy.fallbackOwner;
  assert.ok(validatePublication(p).length);
});
