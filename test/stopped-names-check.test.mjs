import test from 'node:test';
import assert from 'node:assert/strict';
import { joinResult } from '../site/join-confirm.mjs';

const run = { repo: 'org/app', ref: 'core/a', login: 'sam', sentAt: 1000 };
const released = (step, at = 2000) => ({ ...run, kind: 'released', at, step });
const text = (...events) => joinResult(run, events, 5000).text;
const plain = 'Task released. Check your terminal for the reason before retrying.';

test('a released task says which step stopped the run', () => {
  assert.deepEqual(joinResult(run, [released('unit-tests')], 5000), { state: 'stopped',
    text: 'Task released: it did not get past “unit-tests”. Check your terminal for details before retrying.' });
  assert.equal(text(released('agent')),
    'Task released: your AI stopped without a finished change. Check your terminal for details before retrying.');
});

test('the latest release names the step', () => {
  assert.match(text(released('unit-tests', 3000), released('policy')), /“unit-tests”/);
});

test('a step from a public comment is cleaned and stays plain text for the page to escape', () => {
  assert.match(text(released('\u202eunit\u0000\u200btests\n')), /“unit tests”/);
  assert.match(text(released('<b>"links" & more</b>')), /“<b>"links" & more<\/b>”/);
});

test('a release without a readable step keeps the general text', () => {
  for (const step of [undefined, null, '', ' ', '\u200b\n', 7, ['policy'], {}]) assert.equal(text(released(step)), plain);
});
