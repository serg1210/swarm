import test from 'node:test';
import assert from 'node:assert/strict';
import { versionChecklist } from '../../../../site/checklist.mjs';

test('one pasteable version, preserving order and work still in review', () => {
  const ms = { title: 'v1 Plan', benefit: 'Choose a date', tasks: [
    { ref: 'core/a', state: 'm', title: 'old', outcome: 'See a date' },
    { ref: 'core/b', state: 'r', title: 'Explain\n  a delay' },
    { ref: 'core/c', state: 'u', title: 'Keep history' },
  ] };
  const before = structuredClone(ms);
  assert.equal(versionChecklist(ms), [
    '## v1 Plan', 'Choose a date', '', '- [x] core/a — See a date',
    '- [ ] core/b — Explain a delay', '- [ ] core/c — Keep history',
  ].join('\n'));
  assert.deepEqual(ms, before);
});

test('no false completion or phantom tasks', () => {
  for (const state of ['done','m','o','w','q','r','u','blocked','unknown']) {
    const line = versionChecklist({ title: 'v1', tasks: [{ ref: 'x/y', title: 'Try it', state }] });
    const mark = ['done','m'].includes(state) ? 'x' : ' ';
    assert.equal(line, '## v1\n\n- [' + mark + '] x/y — Try it');
  }
  for (const ms of [null, {}, { tasks: [] }]) assert.equal(versionChecklist(ms), '');
});
