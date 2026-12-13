import test from 'node:test';
import assert from 'node:assert/strict';
import { trackProposal } from '../../../../site/track-project.mjs';

test('an interrupted second page cannot turn an old closure into a final decision', async () => {
  const key = { repo: 'team/app', id: 37 };
  const issue = (number, state) => ({ number, state, title: '[Project] team/app',
    body: '<!-- swarm-project:v1 37 team/app -->\nGoal', html_url: 'https://github.com/serg1210/swarm/issues/' + number });
  const first = Array.from({ length: 100 }, (_, i) => ({ number: i + 1 }));
  first[0] = issue(1, 'closed');
  const check = page => trackProposal(key, async n => n === 1 ? first : page, []);
  assert.deepEqual(await check(null), { state: 'unknown', url: null });
  assert.deepEqual(await check([]), { state: 'closed', url: first[0].html_url });
  const later = issue(101, 'open');
  assert.deepEqual(await check([later]), { state: 'pending', url: later.html_url });
  first[1] = issue(2, 'open');
  assert.deepEqual(await check(null), { state: 'pending', url: first[1].html_url });
});
