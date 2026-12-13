import test from 'node:test';
import assert from 'node:assert/strict';
import { taskTemplate } from '../src/task-template.mjs';
import { parseFrontmatter, setLogSink } from '../src/util.mjs';
import { main } from '../src/cli.mjs';

test('swarm new-task prints a parseable task file', async () => {
  const lines = [];
  const prev = setLogSink((l) => lines.push(l));
  try {
    await main(['new-task', '--title', 'true', '--size', 'M', '--paths', 'src/a.mjs, test/**', '--verify', 'node --test a,b']);
  } finally {
    setLogSink(prev);
  }
  const { meta } = parseFrontmatter(lines.join('\n'));
  assert.deepEqual(meta, { title: 'true', size: 'M', paths: ['src/a.mjs', 'test/**'], verify: ['node --test a,b'] });
});

test('task template round-trips through parseFrontmatter', () => {
  const text = taskTemplate({ title: '  Add a thing ', size: 'L', paths: ['src/a.mjs', 'test/**'], verify: ['node --test test/a.test.mjs', 'npm run lint, twice'] });
  const { meta, body } = parseFrontmatter(text);
  assert.deepEqual(meta, {
    title: 'Add a thing',
    size: 'L',
    paths: ['src/a.mjs', 'test/**'],
    verify: ['node --test test/a.test.mjs', 'npm run lint, twice'],
  });
  assert.match(body, /^## Goal\n\S.*$/m);
  assert.match(body, /^## Acceptance\n\S.*$/m);
  assert.ok(body.indexOf('## Goal') < body.indexOf('## Acceptance'));
});

test('task template keeps awkward titles as strings', () => {
  for (const title of ['42', 'true', 'false', 'null', '3.5', 'Fix: the "thing"', '[draft] cleanup', '{x}', '# hash', 'back\\slash', '---']) {
    assert.strictEqual(parseFrontmatter(taskTemplate({ title })).meta.title, title, title);
  }
});

test('task template defaults and omitted verify', () => {
  const { meta } = parseFrontmatter(taskTemplate({ title: 'x' }));
  assert.equal(meta.size, 'S');
  assert.deepEqual(meta.paths, []);
  assert.ok(!('verify' in meta));
  assert.ok(!('verify' in parseFrontmatter(taskTemplate({ title: 'x', verify: [] })).meta));
});

test('task templates preserve optional release scope and reject malformed values', () => {
  const template = (scope) => taskTemplate({ title: 'x', scope });
  assert.ok(!('scope' in parseFrontmatter(template()).meta));
  for (const scope of ['must', 'cut']) assert.equal(parseFrontmatter(template(scope)).meta.scope, scope);
  for (const scope of ['later', 'MUST', '', null, ['cut']]) assert.throws(() => template(scope), RangeError);
});

test('task template rejects bad input', () => {
  assert.throws(() => taskTemplate(), TypeError);
  assert.throws(() => taskTemplate({ title: '' }), TypeError);
  assert.throws(() => taskTemplate({ title: ' \t ' }), TypeError);
  assert.throws(() => taskTemplate({ title: 'a\nb' }), TypeError);
  assert.throws(() => taskTemplate({ title: 'a\r\nb' }), TypeError);
  assert.throws(() => taskTemplate({ title: 'x', size: 's' }), RangeError);
  assert.throws(() => taskTemplate({ title: 'x', size: 'XL' }), RangeError);
});
