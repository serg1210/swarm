import test from 'node:test';
import assert from 'node:assert/strict';
import { whoBuildsWhat } from '../../../../site/story.mjs';

const tasks = [{ ref: 'core/a', title: 'Write the glossary' }];
const now = new Date('2026-12-10T00:00:00Z');
const shipped = (...handles) => handles.map((handle) => ({ task: 'core/a', handle, ts: '2026-12-09T00:00:00Z' }));

test('open pull requests and shipped work name several people with "and"', () => {
  const pulls = [{ ref: 'core/a', who: 'alice' }, { ref: 'core/a', who: 'bob' }];
  assert.equal(whoBuildsWhat({ tasks, pulls, now })[0].text, 'alice and bob have open pull requests for "Write the glossary"');
  assert.equal(whoBuildsWhat({ tasks, receipts: shipped('alice', 'bob', 'carol'), now })[0].text,
    'alice, bob and carol shipped "Write the glossary"');
});

test('one person and working agents read as before', () => {
  assert.equal(whoBuildsWhat({ tasks, receipts: shipped('alice'), now })[0].text, 'alice shipped "Write the glossary"');
  const claims = [{ ref: 'core/a', who: 'alice' }, { ref: 'core/a', who: 'bob' }];
  assert.equal(whoBuildsWhat({ tasks, claims, now })[0].text, 'alice\'s agent is working on "Write the glossary" together with bob\'s agent');
});
