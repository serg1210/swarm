import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../../../../src/lint.mjs';

const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

function repo(tasks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-fields-'));
  roots.push(root);
  const dir = path.join(root, '.swarm', 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm', 'projects', 'p', 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }] }));
  for (const [id, front] of Object.entries(tasks)) fs.writeFileSync(path.join(dir, id + '.md'), `---\ntitle: Task ${id}\n${front}---\n## Goal\n\nDo it.\n`);
  return root;
}
const problemsOf = (root, id) => lintRepo(root).filter(p => p.file.endsWith('/' + id + '.md')).map(p => p.problem);

test('a size other than S, M or L is reported', () => {
  const root = repo({ lower: 'size: s\n', big: 'size: XL\n', ok: 'size: S\n', none: '' });
  assert.ok(problemsOf(root, 'lower').some(p => /size/i.test(p)), 'size: s');
  assert.ok(problemsOf(root, 'big').some(p => /size/i.test(p)), 'size: XL');
  assert.deepEqual(problemsOf(root, 'ok'), []);
  assert.deepEqual(problemsOf(root, 'none'), []);
});

test('a verify that is not a list of steps is reported', () => {
  const root = repo({
    text: 'verify: "node --test x.mjs"\n', number: 'verify: [42]\n', step: 'verify: [{"name":"x"}]\n',
    list: 'verify: ["node --test x.mjs"]\n', steps: 'verify: [{"name":"x","run":"true"}]\n',
  });
  for (const id of ['text', 'number', 'step']) assert.ok(problemsOf(root, id).some(p => /verify/i.test(p)), id);
  assert.deepEqual(problemsOf(root, 'list'), []);
  assert.deepEqual(problemsOf(root, 'steps'), []);
});
