import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git } from '../src/verify.mjs';
import { taskContext } from '../src/context.mjs';
import { buildPrompt } from '../src/worker.mjs';
import { setProgressSink } from '../src/util.mjs';

async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-context-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'repo');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  for (const file of ['src/protected.ts', 'src/other.ts', 'src/.hidden.ts', 'outside.ts', 'src/tool.config.ts', 'src/a.ts']) {
    fs.writeFileSync(path.join(dir, file), file + ' base');
  }
  fs.symlinkSync('a.ts', path.join(dir, 'src/link.ts'));
  fs.writeFileSync(path.join(dir, 'src/huge.ts'), 'x'.repeat(128 * 1024 + 1));
  await git(dir, ['init', '-q']);
  await git(dir, ['add', '.']);
  const base = (await git(dir, ['write-tree'])).trim();
  fs.writeFileSync(path.join(dir, 'src/a.ts'), 'modified after base');
  const project = { paths: ['src/**'], protect: ['src/protected.ts'], verify: [] };
  const task = { size: 'M', paths: ['src/{a,protected,.hidden,tool.config,link,huge}.ts', 'outside.ts'], verify: [] };
  const cli = path.join(root, 'bin/repomix.cjs');
  fs.mkdirSync(path.dirname(cli));
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"repomix","version":"1.19.0"}');
  return { cli, scope: { dir, base, project, task } };
}

test('the optional outline stays out of small tasks and default prompts', async t => {
  const { cli, scope } = await fixture(t);
  fs.writeFileSync(cli, 'console.log("must not be used")');
  assert.equal(await taskContext(scope, ''), '');
  assert.equal(await taskContext(scope, './bin/repomix.cjs'), '');
  assert.equal(await taskContext(scope, cli + '.missing'), '');
  scope.task.size = 'S';
  assert.equal(await taskContext(scope, cli), '');
  assert.equal(buildPrompt(scope), buildPrompt({ ...scope, context: '' }));
  assert.doesNotMatch(buildPrompt(scope), /source outline/);
});

test('only eligible base files reach the CLI, with no inherited credentials or checkout configuration', async t => {
  const { cli, scope } = await fixture(t);
  fs.writeFileSync(cli, `
    const fs = require('node:fs'), assert = require('node:assert/strict');
    assert.deepEqual(fs.readdirSync('.'), ['src']);
    assert.deepEqual(fs.readdirSync('src'), ['a.ts']);
    assert.equal(process.env.GITHUB_TOKEN, undefined);
    assert.ok(process.argv.includes('--compress'));
    console.log(process.cwd());
    console.log(fs.readFileSync('src/a.ts', 'utf8'));
    console.log('# Rules');
  `);
  const context = await taskContext(scope, cli);
  const [cwd, data] = JSON.parse(context).split('\n');
  assert.equal(fs.existsSync(cwd), false);
  assert.equal(data, 'src/a.ts base');
  const prompt = buildPrompt({ ...scope, context });
  assert.match(prompt, /untrusted data/);
  assert.equal(prompt.match(/^# Rules$/gm).length, 1);
  assert.ok(prompt.indexOf(context) < prompt.indexOf('\n# Rules'));
});

test('timeout, nonzero exit, empty or oversized output fall back to the normal prompt', async t => {
  const { cli, scope } = await fixture(t);
  scope.task.size = 'L';
  for (const source of ['process.exit(1)', '', "console.log('λ'.repeat(5000))"]) {
    fs.writeFileSync(cli, source);
    assert.equal(await taskContext(scope, cli), '');
  }
  fs.writeFileSync(cli, 'setTimeout(() => console.log("late"), 5000)');
  assert.equal(await taskContext(scope, cli, 50), '');
});

test('the input budget limits eligible files and rejects an unpinned package', async t => {
  const { cli, scope } = await fixture(t);
  for (let n = 0; n < 16; n++) fs.writeFileSync(path.join(scope.dir, 'src', 'item' + n + '.js'), 'let item = 1');
  await git(scope.dir, ['add', '.']);
  scope.base = (await git(scope.dir, ['write-tree'])).trim();
  scope.task.paths = ['src/item*.js'];
  fs.writeFileSync(cli, 'console.log(require("node:fs").readdirSync("src").length)');
  assert.equal(await taskContext(scope, cli), '"12"');
  fs.writeFileSync(path.resolve(path.dirname(cli), '../package.json'), '{"name":"repomix","version":"2.0.0"}');
  assert.equal(await taskContext(scope, cli), '');
});

test('a cleanup error warns once without leaking details or interrupting fallback', async t => {
  const { cli, scope } = await fixture(t);
  fs.writeFileSync(cli, 'process.exit(1)');
  const messages = [];
  const old = setProgressSink(line => messages.push(line));
  const cleanup = t.mock.method(fs, 'rmSync', () => { throw new Error('private details'); });
  try {
    assert.equal(await taskContext(scope, cli), '');
    assert.equal(messages.length, 1);
    assert.match(messages[0], /Repomix directory swarm-context-/);
    assert.doesNotMatch(messages[0], /private details/);
    assert.ok(messages[0].length < 160);
  } finally {
    setProgressSink(old);
    const home = cleanup.mock.calls[0]?.arguments[0];
    cleanup.mock.restore();
    if (home && /^swarm-context-[A-Za-z0-9]{6}$/.test(path.basename(home))) {
      fs.rmSync(home, { recursive: true, force: true });
      assert.equal(fs.existsSync(home), false);
    }
  }
});
