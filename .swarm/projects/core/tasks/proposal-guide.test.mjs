import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

test('the no-code guide makes it easy to propose a non-duplicate, verifiable fix', () => {
  const file = new URL('../../../../docs/PROPOSE-A-FIX.md', import.meta.url);
  assert.ok(existsSync(file), 'Add the proposal guide');
  const doc = readFileSync(file, 'utf8');
  const words = doc.trim().split(/\s+/).length;
  assert.ok(words >= 100 && words <= 350);
  for (const page of ['issues', 'pulls']) assert.ok(doc.includes('https://github.com/serg1210/swarm/' + page));
  const template = doc.match(/\x60{3}[^\n]*\n([\s\S]+?)\x60{3}/)?.[1] || '';
  for (const term of [/impact/i, /evidence/i, /change/i, /check/i]) assert.match(template, term);
  for (const term of [/example/i, /refactor/i, /maintainer/i, /without (?:a )?GitHub/i]) assert.match(doc, term);
});
