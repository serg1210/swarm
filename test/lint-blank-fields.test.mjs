import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../src/lint.mjs';
import { loadProject } from '../src/project.mjs';

const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

function repo(tasks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-blank-fields-'));
  roots.push(root);
  const dir = path.join(root, '.swarm', 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm', 'projects', 'p', 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }] }));
  for (const [id, front] of Object.entries(tasks)) fs.writeFileSync(path.join(dir, id + '.md'), `---\ntitle: Task ${id}\n${front}---\n## Goal\n\nDo it.\n\n## Acceptance\n\n- Done.\n`);
  return root;
}
const problemsOf = (root, id) => lintRepo(root).filter((p) => p.file.endsWith('/' + id + '.md')).map((p) => p.problem);

test('lint accepts a blank or null size and verify, which the loader defaults', () => {
  const root = repo({ empty: 'size:\nverify:\n', spaces: 'size:  \nverify:  \n', nulls: 'size: null\nverify: null\n', quoted: 'size: ""\nverify: ""\n' });
  assert.deepEqual(loadProject(root, 'p').tasks.map((t) => [t.size, t.verify]), Array(4).fill(['M', []]));
  assert.deepEqual(lintRepo(root), []);
});

test('lint still reports a size or verify that is wrong rather than blank', () => {
  const root = repo({ size: 'size: " "\n', number: 'size: 0\n', text: 'verify: " "\n', object: 'verify: {}\n', entries: 'verify: [42, "", " ", [], null]\n' });
  assert.deepEqual(problemsOf(root, 'size'), ['size " " must be S, M or L']);
  assert.deepEqual(problemsOf(root, 'number'), ['size "0" must be S, M or L']);
  for (const id of ['text', 'object']) assert.deepEqual(problemsOf(root, id), ['verify must be a list of commands or { name, run } steps'], id);
  assert.deepEqual(problemsOf(root, 'entries'), [0, 1, 2, 3, 4].map((i) => `verify[${i}] must be a command or a { name, run } step`));
});

test('lint names each field a verify step is missing, at its own index', () => {
  const root = repo({ steps: 'verify: ["true", {"name":"x"}, {"name":"x","run":"true"}, {"name":" ","run":"true"}, {"name":null,"run":" "}]\n' });
  assert.deepEqual(problemsOf(root, 'steps'), [
    'verify[1] is missing "run"', 'verify[3] is missing "name"', 'verify[4] is missing "name"', 'verify[4] is missing "run"',
  ]);
});

test('an imported task still needs a verify step when verify is blank', () => {
  const root = repo({ imported: 'sourceIssue: https://github.com/o/r/issues/1\noutcome: It works\npaths: ["src/a.mjs"]\nverify:\n' });
  assert.deepEqual(problemsOf(root, 'imported'), ['an imported task needs a verify step']);
});
