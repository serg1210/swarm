import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSnippet } from '../../../../src/schedule.mjs';

test('only whole task counts can reach cron or launchd', () => {
  for (const platform of ['darwin', 'linux']) {
    const snippet = maxTasks => scheduleSnippet({ platform, nodePath: '/n', binPath: '/b', maxTasks, hours: 0.5 });
    for (const n of [1.5, '0.1', true, [2], '', null, 0, -1, Infinity, 2 ** 53]) assert.throws(() => snippet(n), /--max-tasks/);
    assert.equal(snippet().text, snippet('1').text);
    assert.match(snippet('2').text, /0\.5/);
    assert.equal(snippet(2).text, snippet('2').text);
  }
});
