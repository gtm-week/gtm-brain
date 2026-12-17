import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profile, decisions, campaign } from '../operations/model.mjs';
test('Company fit only uses matching domains, withholds conflicts and preserves zero', () => {
  const field = 'Final_Company_Score';
  const tables = {
    master: { fields: { [field]: field, Country: 'HQ country', HQ: 'Headquarters' } },
  };
  const row = {
    table: 'master',
    matchedBy: ['example.org'],
    answers: { [field]: '0', HQ: 'Sample HQ' },
  };
  const read = (...enrichment: any[]) => profile({ domains: ['example.org'], enrichment }, tables);
  assert.equal(read(row).fit, 0);
  assert.equal(read({ ...row, answers: { [field]: '112' } }).fit, 112);
  assert.equal(read(row).coverage, 0);
  assert.equal(read({ ...row, review: true }).fit, null);
  assert.equal(read({ ...row, matchedBy: ['li:example'] }).fit, null);
  assert.equal(read(row, { ...row, answers: { [field]: '99' } }).fit, null);
});
test('Signal links retain distinct IDs and do not establish a subject', () => {
  const rows = ['one', 'two'].map((id) => ({
    id,
    name: 'same',
    domains: [],
    signals: [{ id: 'one-signal', at: '2026-12-01', title: 'A tool mention' }],
  }));
  const items = decisions({
    week: { tasks: [] },
    appointments: [],
    accounts: { rows },
    campaigns: [],
    inbound: { leads: [] },
    calls: [],
    brain: { facts: [], runs: [] },
  });
  assert.equal(items.length, 3);
  assert.deepEqual(items[2].record.links, ['one', 'two']);
  assert.match(items[2].reason, /unconfirmed/);
});
test('Missing campaign counts remain unknown and missing entries stay unexplained', () => {
  const read = (progressStats: object) =>
    campaign('example', { asOf: '2026-12-01' }, { campaign: { progressStats } }, 0);
  assert.equal(read({}).gap, null);
  assert.equal(
    read({
      totalUsers: 20,
      totalUsersPending: 0,
      totalUsersInProgress: 0,
      totalUsersFinished: 14,
      totalUsersFailed: 3,
    }).gap,
    3,
  );
});
