import test from 'node:test';
import assert from 'node:assert/strict';
import { joinResult } from '../../../../site/join-confirm.mjs';

// The page shows a submission only with its pull request number.
const state = (...args) => joinResult(...args).state;

test('same-second completion is independent of response order', () => {
  const s = { repo: 'org/lib', login: 'sam', ref: 'core/start', sentAt: 1000 };
  const event = (kind, at = 2000) => ({ ...s, at, kind });
  const submitted = { ...event('submitted'), pr: 7 }, released = event('released'), progress = event('progress');
  for (const rows of [[submitted, released, progress], [progress, released, submitted], [released, submitted]]) {
    assert.equal(state(s, Object.freeze(rows), 3000), 'submitted');
  }
  assert.equal(state(s, [released, progress], 3000), 'stopped');
  assert.equal(state(s, [event('released', 3000), submitted], 3000), 'stopped');
  assert.equal(state(s, [released, { ...submitted, login: 'someone' }], 3000), 'stopped');
});
