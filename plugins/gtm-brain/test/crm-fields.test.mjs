import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../skills/gtmb-crm-fields/' + file, import.meta.url), 'utf8');

test('the setup method preserves the full field map per CRM object', () => {
  const method = read('references/method.md');
  const sections = method.split('### On ').slice(1);
  const fields = sections.map(section => [...section.matchAll(/^\| [^|]+ \| \`(\w+)\` \|/gm)].map(match => match[1]));
  assert.deepEqual(fields, [
    ['relationship_type', 'relationship_strength', 'contact_source', 'source_detail', 'person_tags', 'icp_tier', 'segment', 'last_real_touch', 'next_touch_due', 'reengagement_play'],
    ['relationship_type', 'icp_tier', 'segment'],
    ['hs_next_step', 'next_step_date', 'stalled_since', 'deal_play'],
  ]);
  assert.match(method, /Mateusz Sekta, Vanderbuild/);
});

test('both provider guides resolve and the skill describes partial progress and resumption', () => {
  const skill = read('SKILL.md');
  for (const link of skill.matchAll(/\]\(([^)]+\.md)\)/g)) assert.ok(read(link[1]).length);
  assert.match(skill, /empty brain/i);
  assert.match(skill, /Defer only the dependent field/);
  assert.match(skill, /exact words/);
  assert.match(skill, /append a new decision/);
  assert.match(skill, /CRM operating rules/);
  assert.match(read('references/hubspot.md'), /hs_next_step/);
  assert.match(read('references/attio.md'), /read the view back/);
});
