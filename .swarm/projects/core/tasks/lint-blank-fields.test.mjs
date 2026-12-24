import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../../../../src/lint.mjs';
import { loadProject } from '../../../../src/project.mjs';

const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

function repo(tasks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-blank-'));
  roots.push(root);
  const dir = path.join(root, '.swarm', 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm', 'projects', 'p', 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }] }));
  for (const [id, front] of Object.entries(tasks)) fs.writeFileSync(path.join(dir, id + '.md'), `---\ntitle: Task ${id}\n${front}---\n## Goal\n\nDo it.\n`);
  return root;
}
const problemsOf = (root, id) => lintRepo(root).filter(p => p.file.endsWith('/' + id + '.md')).map(p => p.problem);
const NOT_A_STEP = i => `verify[${i}] must be a command or a { name, run } step`;

test('a blank size or verify passes, as the loader accepts it', () => {
  const blank = { 'blank-size': 'size:\n', 'null-size': 'size: null\n', 'blank-verify': 'verify:\n', 'null-verify': 'verify: null\n' };
  const root = repo(blank);
  for (const task of loadProject(root, 'p').tasks) {
    assert.equal(task.size, 'M', task.id);
    assert.deepEqual(task.verify, [], task.id);
  }
  for (const id of Object.keys(blank)) assert.deepEqual(problemsOf(root, id), [], id);
});

test('a verify step says which field is missing', () => {
  const root = repo({
    'no-run': 'verify: [{"name":"x"}]\n',
    'no-name': 'verify: ["true", {"run":"true"}]\n',
    'blank-name': 'verify: [{"name":" ","run":"true"}]\n',
    'blank-run': 'verify: [{"name":"x","run":""}]\n',
    neither: 'verify: [{}]\n',
  });
  assert.deepEqual(problemsOf(root, 'no-run'), ['verify[0] is missing "run"']);
  assert.deepEqual(problemsOf(root, 'no-name'), ['verify[1] is missing "name"']);
  assert.deepEqual(problemsOf(root, 'blank-name'), ['verify[0] is missing "name"']);
  assert.deepEqual(problemsOf(root, 'blank-run'), ['verify[0] is missing "run"']);
  assert.deepEqual(problemsOf(root, 'neither').sort(), ['verify[0] is missing "name"', 'verify[0] is missing "run"']);
});

test('real mistakes are still reported', () => {
  const root = repo({
    lower: 'size: s\n', big: 'size: XL\n', text: 'verify: "node --test x.mjs"\n',
    entries: 'verify: [42, "", [], null, "true"]\n', ok: 'size: S\nverify: ["true", {"name":"x","run":"true"}]\n',
  });
  assert.ok(problemsOf(root, 'lower').some(p => /size/.test(p)));
  assert.ok(problemsOf(root, 'big').some(p => /size/.test(p)));
  assert.deepEqual(problemsOf(root, 'text'), ['verify must be a list of commands or { name, run } steps']);
  assert.deepEqual(problemsOf(root, 'entries'), [0, 1, 2, 3].map(NOT_A_STEP));
  assert.deepEqual(problemsOf(root, 'ok'), []);
});
