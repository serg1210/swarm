import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFirst } from '../../../../src/first.mjs';

const preview = {
  repo: 'o/demo', task: 'core/a', size: 'S', title: 'Fix a thing', paths: ['src/a.mjs'], checks: ['unit'],
  publication: 'May open a pull request.', start: 'npx github:serg1210/swarm first --repo o/demo --task core/a --start ' + 'a'.repeat(40),
};

test('the preview header does not promise zero quota use', () => {
  for (const p of [preview, { task: null, reason: 'Nothing open.' }]) {
    const [header, ...rest] = renderFirst(p).split('\n');
    assert.doesNotMatch(header, /quota spent|no quota|nothing spent/i, 'header must not claim no quota was used');
    assert.match(header, /preview/i);
    assert.match(header, /task agent/i, 'header should say no Swarm task agent was started');
    assert.match(header, /claim/i, 'header should still say nothing was claimed');
    assert.ok(rest.length > 0);
  }
  assert.ok(renderFirst(preview).includes(preview.start));
  assert.ok(renderFirst({ task: null, reason: 'Nothing open.' }).endsWith('\nNothing open.'));
});
