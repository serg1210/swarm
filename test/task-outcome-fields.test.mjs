import test from 'node:test';
import assert from 'node:assert/strict';
import { taskTemplate } from '../src/task-template.mjs';
import { parseFrontmatter, setLogSink } from '../src/util.mjs';
import { main } from '../src/cli.mjs';

async function capture(argv) {
  const lines = [];
  const prev = setLogSink((l) => lines.push(l));
  try {
    await main(argv);
  } finally {
    setLogSink(prev);
  }
  return lines.join('\n');
}

test('swarm new-task writes --outcome and --feature into the frontmatter', async () => {
  const out = await capture(['new-task', '--title', 'x', '--paths', 'src/a.mjs', '--outcome', ' Faster: "setup" ', '--feature', 'true']);
  const { meta } = parseFrontmatter(out);
  assert.deepEqual(meta, { title: 'x', size: 'S', paths: ['src/a.mjs'], outcome: 'Faster: "setup"', feature: 'true' });
});

test('swarm help lists --outcome and --feature', async () => {
  const out = await capture(['help']);
  assert.match(out, /--outcome/);
  assert.match(out, /--feature <text>/);
});

test('task template keeps outcome and feature as trimmed strings and preserves the rest', () => {
  const base = taskTemplate({ title: 'x', size: 'M', paths: ['a'], verify: ['node --test'] });
  const text = taskTemplate({ title: 'x', size: 'M', paths: ['a'], verify: ['node --test'], outcome: '  42 ', feature: '[draft] #1' });
  const { meta, body } = parseFrontmatter(text);
  assert.deepEqual(meta, { title: 'x', size: 'M', paths: ['a'], verify: ['node --test'], outcome: '42', feature: '[draft] #1' });
  assert.equal(body, parseFrontmatter(base).body);
  assert.match(text, /^outcome: "42"$/m);
});

test('task template leaves absent outcome and feature out', () => {
  const text = taskTemplate({ title: 'x' });
  assert.doesNotMatch(text, /outcome|feature/);
  const { meta } = parseFrontmatter(taskTemplate({ title: 'x', outcome: 'o' }));
  assert.ok(!('feature' in meta));
  assert.equal(meta.outcome, 'o');
});

test('task template enforces the lint length limits', () => {
  assert.equal(parseFrontmatter(taskTemplate({ title: 'x', outcome: 'o'.repeat(120), feature: 'f'.repeat(60) })).meta.feature, 'f'.repeat(60));
  assert.equal(parseFrontmatter(taskTemplate({ title: 'x', outcome: ` ${'o'.repeat(120)} ` })).meta.outcome, 'o'.repeat(120));
  assert.throws(() => taskTemplate({ title: 'x', outcome: 'o'.repeat(121) }), RangeError);
  assert.throws(() => taskTemplate({ title: 'x', feature: 'f'.repeat(61) }), RangeError);
});

test('task template rejects blank, multiline and non-string outcome and feature', () => {
  for (const key of ['outcome', 'feature']) {
    for (const bad of ['', ' \t ', 'a\nb', 'a\r\nb', 'a\rb', 42, true, null, ['a'], {}]) {
      assert.throws(() => taskTemplate({ title: 'x', [key]: bad }), TypeError, `${key}=${JSON.stringify(bad)}`);
    }
  }
});

test('swarm new-task rejects a blank --outcome', async () => {
  await assert.rejects(() => capture(['new-task', '--title', 'x', '--outcome', '  ']), TypeError);
});
