import test from 'node:test';
import assert from 'node:assert/strict';
import { taskTemplate } from '../../../../src/task-template.mjs';

test('a blank verify command is refused', () => {
  for (const blank of ['', '  ', '\t']) {
    assert.throws(() => taskTemplate({ title: 'x', verify: [blank] }), (e) => e instanceof TypeError && /verify/.test(e.message), JSON.stringify(blank));
  }
  assert.throws(() => taskTemplate({ title: 'x', verify: ['node --test', ' '] }), TypeError);
});

test('valid and omitted verify commands are unchanged', () => {
  assert.match(taskTemplate({ title: 'x', verify: ['npm run lint, twice'] }), /\nverify: \["npm run lint, twice"\]\n/);
  assert.doesNotThrow(() => taskTemplate({ title: 'x' }));
});
