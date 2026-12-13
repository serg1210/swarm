import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSnippet } from '../src/schedule.mjs';

const snippet = (platform, hours) => scheduleSnippet({ platform, nodePath: '/n', binPath: '/b', hours });

test('hours above 168 are refused on both platforms', () => {
  for (const platform of ['darwin', 'linux']) {
    for (const hours of [168.5, '168.5', '500']) {
      assert.throws(() => snippet(platform, hours), /--hours.*\b168\b/, `${platform}: ${hours}`);
    }
  }
});

test('168 hours is accepted on both platforms', () => {
  assert.match(snippet('darwin', '168').text, /<string>--only-if-expiring<\/string>\s*<string>168<\/string>/);
  assert.equal(snippet('linux', 168).text, '17 * * * * /n /b run --only-if-expiring 168 --max-tasks 1\n');
});
