import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPreview, renderFirst } from '../../../../src/first.mjs';

const vision = 'Anyone can explore an open city that volunteers built.';
const description = 'An open-world game engine.';
const row = (project) => ({
  state: 'open', repo: 'org/game', github: 'org/game', base: 'a'.repeat(40),
  project: { id: 'city', name: 'Open City', verify: [{ name: 'unit', run: 'node --test' }], ...project },
  task: { ref: 'city/lamps', title: 'Light the street lamps at dusk', outcome: 'Streets are lit at night', size: 'S', paths: ['src/lamps.mjs'], verify: [] },
});
const visionLines = (preview) => renderFirst(preview).split('\n').filter((l) => l.startsWith('Project vision'));

test('the preview carries the project vision and prints it before the editable paths', () => {
  const preview = firstPreview([row({ vision, description })]);
  assert.equal(preview.vision, vision, 'the preview must include the project vision');
  const lines = visionLines(preview);
  assert.equal(lines.length, 1);
  assert.ok(lines[0].includes(vision));
  const text = renderFirst(preview);
  assert.ok(text.indexOf(vision) < text.indexOf('src/lamps.mjs'), 'why comes before what may be edited');
});

test('the description stands in for a missing or blank vision', () => {
  for (const missing of [undefined, null, '', '   ']) {
    const preview = firstPreview([row({ vision: missing, description })]);
    assert.equal(preview.vision, description, JSON.stringify(missing));
    assert.ok(visionLines(preview)[0]?.includes(description));
  }
});

test('hidden characters never reach the terminal and cannot add a line', () => {
  const plain = renderFirst(firstPreview([row({ vision })])).split('\n').length;
  const text = renderFirst(firstPreview([row({ vision: 'Build\nit \u001b[31mnow\u202e' })]));
  assert.ok(text.includes('Project vision'));
  assert.doesNotMatch(text, /[\u001b\u202e]/);
  assert.equal(text.split('\n').length, plain);
});

test('a project that states nothing gets no field and no line, and the rest is unchanged', () => {
  const bare = firstPreview([row({ vision: null, description: ' ' })]);
  assert.equal(Object.hasOwn(bare, 'vision'), false);
  assert.deepEqual(visionLines(bare), []);
  const { vision: shown, ...rest } = firstPreview([row({ vision })]);
  assert.ok(shown);
  assert.deepEqual(rest, bare);
  assert.ok(renderFirst({ ...bare, vision }).endsWith(bare.start), 'the start command stays last');
  const empty = firstPreview([]);
  assert.equal(empty.task, null);
  assert.doesNotMatch(renderFirst(empty), /Project vision/);
});
