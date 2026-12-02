import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { listDocuments, readDocument } from '../lib/documents.mjs';
import { makeBrain } from './helpers/layouts.mjs';

const skill = new URL('../skills/gtmb-offer/', import.meta.url);
const read = name => readFileSync(new URL(name, skill), 'utf8');

test("the offer mentor links Pawlak's interview and report and uses the document writer", () => {
  const entry = read('SKILL.md');
  for (const [, ref] of entry.matchAll(/\]\(([^)]+\.md)\)/g)) assert.ok(existsSync(new URL(ref, skill)), ref);
  assert.equal((read('references/method.md').match(/^## \d+\./gm) || []).length, 13);
  assert.equal((read('references/report-template.md').match(/^## \d+\./gm) || []).length, 10);
  assert.match(entry, /status: draft/);
  assert.match(entry, /owner\s+proposal/);
});

for (const layout of [1, 2, 3, 4]) {
  test(`an offering assessment can be previewed, saved and revised on layout ${layout}`, t => {
    const { root, run } = makeBrain(t, { layout });
    const documents = (...args) => {
      const r = run('scripts/gtm-brain-documents/document.mjs', args);
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    const original = '# Offering\n\nBuyers can start with one warehouse.';
    const fields = ['--title', 'Offering', '--applies-to', 'pricing, proposals', '--status', 'draft', '--by', 'ann-lee'];
    const count = listDocuments(root).length;
    documents('--create', ...fields, '--body', original, '--preview');
    assert.equal(listDocuments(root).length, count);
    documents('--create', ...fields, '--body', original);
    const saved = readDocument(root, 'offering');
    assert.ok(saved.body.includes('Buyers can start with one warehouse.'));
    const revised = saved.body + '\n\nMaximum willingness to pay is unknown.';
    documents('--update', saved.path, '--body', revised, '--status', 'draft');
    const updated = readDocument(root, saved.path);
    assert.equal(updated.body, revised);
    assert.deepEqual(updated.applies_to, saved.applies_to);
    assert.equal(listDocuments(root).length, count + 1);
    assert.ok(documents('--show', updated.path).includes(revised));
  });
}

test('a standalone offering.md is adopted without losing its handwritten text or making a second assessment', t => {
  const { root, run } = makeBrain(t);
  const old = '# Offering\n\n**Pilot terms**  \nPayment on acceptance.\n';
  writeFileSync(join(root, 'offering.md'), old);
  const r = run('scripts/gtm-brain-documents/document.mjs', ['--create', '--file', 'offering.md', '--title', 'Offering', '--applies-to', 'proposals', '--status', 'draft']);
  assert.equal(r.status, 0, r.stderr);
  const assessments = listDocuments(root).filter(d => d.slug === 'offering');
  assert.deepEqual(assessments.map(d => d.path), ['offering.md']);
  assert.ok(readFileSync(join(root, assessments[0].path), 'utf8').endsWith(old));
});
