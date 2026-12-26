import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../src/lint.mjs';
import { loadProjects } from '../src/project.mjs';

const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }); });

function repo(tasks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-task-fields-'));
  roots.push(root);
  const dir = path.join(root, '.swarm', 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm', 'projects', 'p', 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }] }));
  for (const [id, front] of Object.entries(tasks)) fs.writeFileSync(path.join(dir, id + '.md'), `---\ntitle: Task ${id}\n${front}---\n## Goal\n\nDo it.\n`);
  return root;
}
const problemsOf = (root, id) => lintRepo(root).filter((p) => p.file.endsWith('/' + id + '.md')).map((p) => p.problem);

test('only must and cut are valid explicit release scopes', () => {
  const root = repo({ required: 'scope: must\n', optional: 'scope: "cut"\n', omitted: '', invalid: 'scope: false\n' });
  assert.deepEqual(lintRepo(root), [{ file: '.swarm/projects/p/tasks/invalid.md', problem: 'scope "false" must be must or cut' }]);
});

test('lint reports a size the loader would not count as S, M or L', () => {
  const root = repo({ lower: 'size: s\n', big: 'size: XL\n', number: 'size: 1\n', s: 'size: S\n', m: 'size: M\n', l: 'size: L\n', none: '' });
  assert.deepEqual(problemsOf(root, 'lower'), ['size "s" must be S, M or L']);
  assert.deepEqual(problemsOf(root, 'big'), ['size "XL" must be S, M or L']);
  assert.deepEqual(problemsOf(root, 'number'), ['size "1" must be S, M or L']);
  for (const id of ['s', 'm', 'l', 'none']) assert.deepEqual(problemsOf(root, id), [], id);
});

test('lint reports a verify that is not a list of commands or { name, run } steps', () => {
  const root = repo({
    text: 'verify: "node --test x.mjs"\n',
    object: 'verify: {"name":"x","run":"true"}\n',
    number: 'verify: [42]\n',
    blank: 'verify: ["  "]\n',
    norun: 'verify: [{"name":"x"}]\n',
    noname: 'verify: [{"run":"true"}]\n',
    list: 'verify: ["node --test x.mjs"]\n',
    steps: 'verify: [{"name":"x","run":"true"}, "node --test y.mjs"]\n',
    empty: 'verify: []\n',
    none: '',
  });
  assert.deepEqual(problemsOf(root, 'text'), ['verify must be a list of commands or { name, run } steps']);
  assert.deepEqual(problemsOf(root, 'object'), ['verify must be a list of commands or { name, run } steps']);
  for (const id of ['number', 'blank']) assert.deepEqual(problemsOf(root, id), ['verify[0] must be a command or a { name, run } step'], id);
  assert.deepEqual(problemsOf(root, 'norun'), ['verify[0] is missing "run"']);
  assert.deepEqual(problemsOf(root, 'noname'), ['verify[0] is missing "name"']);
  for (const id of ['list', 'steps', 'empty', 'none']) assert.deepEqual(problemsOf(root, id), [], id);
});

test('a string verify that lint now reports is the one that breaks loading the project', () => {
  const root = repo({ text: 'verify: "node --test x.mjs"\n' });
  assert.throws(() => loadProjects(root), /map is not a function/);
  assert.ok(problemsOf(root, 'text').length);
});
