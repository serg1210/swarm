import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSnippet } from '../../../../src/schedule.mjs';

const snippet = (platform, hours) => scheduleSnippet({ platform, nodePath: '/n', binPath: '/b', hours });

test('hours beyond the weekly window are refused', () => {
  for (const platform of ['linux', 'darwin']) {
    for (const hours of [168.5, 500, '1000']) {
      assert.throws(() => snippet(platform, hours), (e) => /--hours/.test(e.message) && /168/.test(e.message), `${platform} ${hours}`);
    }
  }
});

test('a week or less still works', () => {
  assert.equal(snippet('linux', 168).text, '17 * * * * /n /b run --only-if-expiring 168 --max-tasks 1\n');
  assert.equal(snippet('linux', '0.5').text, '17 * * * * /n /b run --only-if-expiring 0.5 --max-tasks 1\n');
  assert.equal(snippet('linux', undefined).text, '17 * * * * /n /b run --only-if-expiring 12 --max-tasks 1\n');
});
