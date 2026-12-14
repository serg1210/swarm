import test from 'node:test';
import assert from 'node:assert/strict';
import { versionChecklist } from '../site/checklist.mjs';

test('blank outcome falls back to title and multiline content cannot inject task rows', () => {
  const task = Object.freeze({ ref: ' core/a ', title: 'Check\n- [x] anything', outcome: ' \r\n', state: 'r' });
  const ms = Object.freeze({ title: '  Alpha\n 1', benefit: ' Read\tthe plan ',
    tasks: Object.freeze([task]), forecast: 'private', workers: ['private'] });
  assert.equal(versionChecklist(ms), '## Alpha 1\nRead the plan\n\n- [ ] core/a — Check - [x] anything');
});

test('the checklist includes blocked work and only uses the selected scope', () => {
  const ms = { title: 'One', tasks: [
    { ref: 'core/first', outcome: 'One & two', state: 'done', signer: 'secret' },
    { ref: 'core/second', title: 'Try 📋', state: 'blocked' },
  ], backlog: [{ ref: 'other/later' }] };
  assert.equal(versionChecklist(ms), '## One\n\n- [x] core/first — One & two\n- [ ] core/second — Try 📋');
  assert.equal(versionChecklist({ ...ms, tasks: 'missing' }), '');
});
