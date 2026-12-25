// The step counter on the live board, from the progress comment to the line a reader sees.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveFeed } from '../site/live.mjs';
import { agentLine } from '../site/project-list.mjs';

const now = Date.parse('2026-12-01T12:00:00Z');
const claims = [{ ref: 'core/a', key: 'k', who: 'bob', t: '2026-12-01T11:50:00Z' }];
const entry = (step, total) => {
  const doc = { kind: 'progress', task: 'core/a', signer: { id: 'k' }, phase: 'checking', status: 'Testing', step, total };
  const body = '<!-- swarm:progress ' + btoa(JSON.stringify(doc)) + ' -->';
  const rows = liveFeed([{ id: 2, body, user: { login: 'bob' }, created_at: '2026-12-01T11:59:00Z' }], { now, claims });
  assert.equal(rows.length, 1, 'the counter never decides whether the agent is shown');
  return rows[0];
};

test('a step past its total leaves the agent line without a counter', () => {
  const e = entry(7, 5);
  assert.deepEqual(e, {
    ref: 'core/a', who: 'bob', key: 'k', phase: 'checking', status: 'Testing',
    step: null, total: null, at: '2026-12-01T11:59:00.000Z', url: '',
  });
  const html = agentLine(e, 'Task A');
  assert.match(html, /Testing/);
  assert.doesNotMatch(html, /step \d|ll-step/);
});

test('the first and last steps still show their counter', () => {
  for (const [step, total] of [[1, 5], [5, 5], [1, 1]]) {
    assert.match(agentLine(entry(step, total), 'Task A'), new RegExp(`>step ${step} of ${total}<`));
  }
});

test('one missing or invalid number does not erase the other', () => {
  for (const [step, total, want] of [[3, undefined, [3, null]], [undefined, 5, [null, 5]], [3, 0, [3, null]]]) {
    const e = entry(step, total);
    assert.deepEqual([e.step, e.total], want);
  }
});
