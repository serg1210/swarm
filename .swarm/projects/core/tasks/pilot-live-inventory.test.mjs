import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('organizers check current work before making invitations', () => {
  const guide = readFileSync(new URL('../../../../docs/PILOT.md', import.meta.url), 'utf8');
  const section = guide.split('## For the person running the pilot')[1];
  assert.doesNotMatch(section, /nine tasks are open/i);
  assert.match(section, /^swarm supply --json$/m);
  assert.match(section, /^swarm pilot --repo serg1210\/swarm --project core$/m);
  assert.match(section, /fewer than five/i);
  assert.match(section, /reserv(e|ation)/i);
  assert.match(section, /independent review/i);
  assert.match(section, /fork/i);
});
