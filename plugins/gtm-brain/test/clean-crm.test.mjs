import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const entry = new URL('../skills/gtmb-clean-crm/SKILL.md', import.meta.url);

test('Clean CRM ships the credited method and resolves its workflow references', () => {
  const skill = readFileSync(entry, 'utf8');
  for (const [, path] of skill.matchAll(/\]\(([^)]+\.md)\)/g)) {
    assert.ok(readFileSync(new URL(path, entry), 'utf8').trim());
  }
  const method = readFileSync(new URL('references/method.md', entry), 'utf8');
  assert.match(method, /Mateusz Sekta, Vanderbuild/);
  assert.match(method, /Two colleagues sharing a domain can be reviewed independently/);
  assert.match(skill, /Review mode leaves CRM and Brain records untouched/);
});
