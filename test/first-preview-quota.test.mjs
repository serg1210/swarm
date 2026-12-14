import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFirst } from '../src/first.mjs';

const preview = {
  repo: 'o/demo', task: 'core/a', size: 'S', title: 'Fix a thing', outcome: 'Things work', paths: ['src/a.mjs'], checks: ['unit'],
  publication: 'May open a pull request.', start: 'npx github:serg1210/swarm first --repo o/demo --task core/a --start ' + 'a'.repeat(40),
};
const header = 'Preview only. No Swarm task agent started and nothing claimed.';

test('the preview header says no task agent started or claim made, without promising zero quota use', () => {
  for (const p of [preview, { task: null, reason: 'Nothing open.' }]) {
    const first = renderFirst(p).split('\n')[0];
    assert.equal(first, header);
    assert.doesNotMatch(first, /quota/i);
  }
});

test('the rest of the preview is unchanged', () => {
  assert.equal(renderFirst({ task: null, reason: 'Nothing open.\nReview a proposed change' }), header + '\nNothing open.\nReview a proposed change');
  assert.equal(renderFirst(preview), [
    header, '', 'o/demo · core/a [S]', 'Fix a thing', 'Things work',
    'Editable paths  src/a.mjs', 'Checks  unit',
    '', 'Starting uses your plan for one attempt. May open a pull request.',
    'To start this task at this revision, run', preview.start,
  ].join('\n'));
});
