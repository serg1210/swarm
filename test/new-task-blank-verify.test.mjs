import test from 'node:test';
import assert from 'node:assert/strict';
import { taskTemplate } from '../src/task-template.mjs';
import { parseFrontmatter, setLogSink } from '../src/util.mjs';
import { main } from '../src/cli.mjs';

const REFUSED = { name: 'TypeError', message: 'verify must not have an empty command' };

test('task template refuses a verify list with an empty or whitespace-only command', () => {
  for (const verify of [[''], ['  '], ['\t'], ['\n'], ['node --test', ' '], ['', 'node --test']]) {
    assert.throws(() => taskTemplate({ title: 'x', verify }), REFUSED, JSON.stringify(verify));
  }
});

test('swarm new-task refuses a blank --verify and prints no task file', async () => {
  const lines = [];
  const prev = setLogSink((l) => lines.push(l));
  try {
    for (const blank of ['', ' ']) await assert.rejects(main(['new-task', '--title', 'x', '--verify', blank]), REFUSED);
  } finally {
    setLogSink(prev);
  }
  assert.deepEqual(lines, []);
});

test('task template keeps valid verify commands exactly as given, and paths as before', () => {
  const verify = ['npm run lint, twice', '  node   --test  a,b '];
  assert.deepEqual(parseFrontmatter(taskTemplate({ title: 'x', verify })).meta.verify, verify);
  for (const none of [undefined, null, []]) assert.ok(!('verify' in parseFrontmatter(taskTemplate({ title: 'x', verify: none })).meta));
  assert.deepEqual(parseFrontmatter(taskTemplate({ title: 'x', paths: [' '] })).meta.paths, [' ']);
});
