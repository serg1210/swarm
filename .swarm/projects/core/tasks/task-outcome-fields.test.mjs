import test from 'node:test';
import assert from 'node:assert/strict';
import { taskTemplate } from '../../../../src/task-template.mjs';
import { parseFrontmatter, setLogSink } from '../../../../src/util.mjs';
import { main } from '../../../../src/cli.mjs';

test('the generator and CLI preserve quoted outcomes and optional features', async () => {
  const meta = opts => parseFrontmatter(taskTemplate({ title: 'T', ...opts })).meta;
  assert.equal(meta({ outcome: '  true  ' }).outcome, 'true');
  assert.equal(meta({ feature: '  Small "fix"  ' }).feature, 'Small "fix"');
  assert.equal(Object.hasOwn(meta({}), 'outcome'), false);
  for (const [key, max] of [['outcome', 120], ['feature', 60]]) {
    assert.equal(meta({ [key]: 'a'.repeat(max) })[key].length, max);
    for (const v of [' ', 4, 'a\nb', 'a'.repeat(max + 1)]) assert.throws(() => meta({ [key]: v }));
  }
  const lines = [];
  const prev = setLogSink(x => lines.push(x));
  try { await main(['new-task', '--title', 'T', '--outcome', 'A: B', '--feature', 'First']); }
  finally { setLogSink(prev); }
  const result = parseFrontmatter(lines.join('\n')).meta;
  assert.equal(result.outcome, 'A: B');
  assert.equal(result.feature, 'First');
});
