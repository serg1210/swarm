import test from 'node:test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { renderLeaderboard } from '../../../../src/ledger.mjs';

const worker = (handle, tasks, costUsd) => ({ id: `${handle}-id`, handle, tasks, costUsd, runners: ['claude'] });
const render = (workers) => stripVTControlCharacters(renderLeaderboard({
  totals: { tasks: workers.reduce((n, w) => n + w.tasks, 0), workers: workers.length, costUsd: 0.5 }, workers,
}));
const row = (text, handle) => text.split('\n').find((line) => line.includes(`${handle}-id`));

test('one task and one worker are singular', () => {
  const text = render([worker('ann', 1, 0.5)]);
  assert.match(text, /1 verified task from 1 worker, \$0\.50 API-equivalent quota donated/);
  assert.match(row(text, 'ann'), /\b1 task\s+\$0\.50\s+claude/);
  assert.ok(!text.includes('(s)'), text);
});

test('every other count is plural', () => {
  const text = render([worker('ann', 12, 0.25), worker('bob', 1, 0.25)]);
  assert.match(text, /13 verified tasks from 2 workers, \$0\.50 API-equivalent quota donated/);
  assert.match(row(text, 'ann'), /\b12 tasks\s+\$0\.25\s+claude/);
  assert.match(row(text, 'bob'), /\b1 task\s+\$0\.25\s+claude/);
  const empty = render([]);
  assert.match(empty, /0 verified tasks from 0 workers/);
  assert.match(empty, /No merged receipts yet\./);
});

test('the cost column lines up across one and many tasks', () => {
  const text = render([worker('ann', 12, 0.25), worker('bob', 1, 0.25)]);
  assert.equal(row(text, 'ann').indexOf('$'), row(text, 'bob').indexOf('$'));
});
