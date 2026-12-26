import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPreview, renderFirst } from '../src/first.mjs';

const vision = 'Every map stays readable offline.';
const description = 'A map viewer.';
const row = (project, state = 'open') => ({
  repo: 'o/maps', github: 'o/maps', state, base: 'a'.repeat(40),
  project: { verify: [{ name: 'unit' }], sandbox: { network: false }, ...project },
  task: { ref: 'p/a', size: 'S', title: 'Cache tiles', outcome: 'Tiles load on a train', paths: ['src/**'], verify: [] },
});
const lines = (project) => renderFirst(firstPreview([row(project)])).split('\n');

test('the vision is one added line between the outcome and the editable paths', () => {
  const bare = lines({});
  const shown = lines({ vision, description });
  const at = shown.indexOf('Project vision  ' + vision);
  assert.equal(shown[at - 1], 'Tiles load on a train');
  assert.equal(shown[at + 1], 'Editable paths  src/**');
  assert.deepEqual(shown.toSpliced(at, 1), bare);
});

test('the description is shown only when no vision is stated', () => {
  assert.equal(firstPreview([row({ vision, description })]).vision, vision);
  for (const missing of [undefined, null, '', ' \n', '\u200b\u202e']) {
    assert.equal(firstPreview([row({ vision: missing, description })]).vision, description);
    assert.ok(lines({ vision: missing, description }).includes('Project vision  ' + description));
  }
});

test('a project that states neither gets no field and no line', () => {
  for (const blank of [undefined, null, '', ' \t', '\u200b']) {
    const p = firstPreview([row({ vision: blank, description: blank })]);
    assert.ok(!('vision' in p));
    for (const text of [renderFirst(p), renderFirst({ ...p, vision: blank })]) assert.doesNotMatch(text, /Project vision/);
  }
});

test('hidden characters in a vision are replaced and stay on its line', () => {
  assert.ok(lines({ vision: 'Maps\nfor\u001b[31m all\u202e' }).includes('Project vision  Maps for [31m all '));
});

test('an empty queue shows no vision', () => {
  const p = firstPreview([row({ vision }, 'claimed')]);
  assert.ok(!('vision' in p));
  assert.doesNotMatch(renderFirst(p), /Project vision/);
});
