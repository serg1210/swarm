import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the adoption guide explains the browser handoff, persistence and review', () => {
  const doc = readFileSync(new URL('../../../../docs/ADOPTING.md', import.meta.url), 'utf8');
  const section = doc.split(/^## Submit a project from the browser\s*$/im)[1]?.split(/^## /m)[0];
  assert.ok(section, 'Add the browser submission section.');
  assert.ok(section.trim().split(/\s+/).length <= 225);
  for (const label of ['https://serg1210.github.io/swarm/', 'Check repository', 'Review draft on GitHub', 'Create', 'Copy share link']) {
    assert.ok(section.includes(label), label);
  }
  for (const term of [/public/i, /issue/i, /cancel/i, /retry|try again/i, /review/i, /registry/i]) assert.match(section, term);
  assert.ok(doc.includes('swarm adopt owner/name --json'));
});
