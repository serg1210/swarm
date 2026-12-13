import test from 'node:test';
import assert from 'node:assert/strict';
import { joinState } from '../site/join-confirm.mjs';

test('same-second events resolve by kind, not by response order', () => {
  const s = { repo: 'org/app', login: 'sam', ref: 'core/a', sentAt: 1000 };
  const event = (kind, at = 2000) => ({ ...s, at, kind });
  const submitted = event('submitted'), released = event('released');
  const progress = event('progress'), claimed = event('claimed');
  for (const rows of [[submitted, released, progress], [progress, submitted, released], [released, claimed, submitted]]) {
    assert.equal(joinState(s, rows, 3000), 'submitted');
  }
  assert.equal(joinState(s, [released, progress, claimed], 3000), 'stopped');
  assert.equal(joinState(s, [progress, released], 3000), 'stopped');
  // A newer timestamp still wins over a higher-ranked older event.
  assert.equal(joinState(s, [submitted, event('progress', 2500)], 3000), 'running');
  assert.equal(joinState(s, [event('released', 2500), submitted], 3000), 'stopped');
  // Login, task and repository checks still apply to tied events.
  for (const other of [{ login: 'other' }, { ref: 'core/b' }, { repo: 'other/app' }]) {
    assert.equal(joinState(s, [progress, { ...submitted, ...other }], 3000), 'running');
  }
  assert.equal(joinState(s, [released, { ...submitted, login: 'SAM', repo: 'Org/App' }], 3000), 'submitted');
});
