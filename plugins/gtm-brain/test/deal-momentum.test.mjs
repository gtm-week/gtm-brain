import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const entry = new URL('../skills/gtmb-deal-momentum/SKILL.md', import.meta.url);

test('Deal Momentum resolves its procedures and keeps review, scheduling and writes distinct', () => {
  const skill = readFileSync(entry, 'utf8');
  for (const [, path] of skill.matchAll(/\]\(([^)]+\.md)\)/g)) {
    assert.ok(readFileSync(new URL(path, entry), 'utf8').trim());
  }
  assert.match(skill, /Review mode leaves CRM, tasks, Brain records and mail untouched/);
  assert.match(skill, /Scheduling requires explicit approval/);
  assert.match(skill, /A draft never starts that clock/);
});

test('the credited lesson preserves all six plays in priority order', () => {
  const method = readFileSync(new URL('references/method.md', entry), 'utf8');
  assert.match(method, /Mateusz Sekta, Vanderbuild/);
  const plays = [...method.matchAll(/^\| ([^|]+?) \|/gm)].map(match => match[1]).slice(1);
  assert.deepEqual(plays, [
    'Answer the open question', 'Send the missing piece', 'Recap and next step',
    'Bring in a second person', 'New timing', 'Close the loop',
  ]);
});
