import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSnippet } from '../src/schedule.mjs';

const platforms = ['darwin', 'linux'];
const snippet = (platform, extra) => scheduleSnippet({ platform, nodePath: '/n', binPath: '/b', ...extra });

test('fractional and non-numeric task counts are refused on both platforms', () => {
  for (const platform of platforms) {
    for (const maxTasks of [1.5, '1.5', '0.1', true, false, [2], [], '', '  ', null, {}, 'two', 0, '0', -1, NaN, Infinity, 2 ** 53]) {
      assert.throws(() => snippet(platform, { maxTasks }), /--max-tasks/, `${platform}: ${JSON.stringify(maxTasks)}`);
    }
  }
});

test('missing task count defaults to one; whole-number strings and numbers match', () => {
  for (const platform of platforms) {
    assert.equal(snippet(platform).text, snippet(platform, { maxTasks: 1 }).text);
    assert.equal(snippet(platform, { maxTasks: undefined }).text, snippet(platform, { maxTasks: '1' }).text);
    assert.equal(snippet(platform, { maxTasks: '3' }).text, snippet(platform, { maxTasks: 3 }).text);
  }
  assert.equal(snippet('linux', { maxTasks: '3' }).text, '17 * * * * /n /b run --only-if-expiring 12 --max-tasks 3\n');
  assert.match(snippet('darwin', { maxTasks: '3' }).text, /<string>--max-tasks<\/string>\s*<string>3<\/string>/);
});

test('fractional hours still work alongside a whole task count', () => {
  assert.equal(snippet('linux', { hours: 0.5, maxTasks: 2 }).text, '17 * * * * /n /b run --only-if-expiring 0.5 --max-tasks 2\n');
  assert.equal(snippet('linux', { hours: '1.5', maxTasks: '2' }).text, '17 * * * * /n /b run --only-if-expiring 1.5 --max-tasks 2\n');
  assert.match(snippet('darwin', { hours: 0.5, maxTasks: 2 }).text, /<string>--only-if-expiring<\/string>\s*<string>0\.5<\/string>\s*<string>--max-tasks<\/string>\s*<string>2<\/string>/);
});
