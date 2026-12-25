import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintRepo, overlapWarnings } from '../../../../src/lint.mjs';

const made = [];
test.after(() => made.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

/** A repository from { 'project/task': { paths, after, status, done, title, goal } }. */
function repo(tasks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-shared-paths-'));
  made.push(root);
  for (const [ref, t] of Object.entries(tasks)) {
    const [project, id] = ref.split('/');
    const dir = path.join(root, '.swarm/projects', project);
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), '{"name":"P","verify":[{"name":"t","run":"true"}]}');
    // Titles and goals share no words, so the warning about similar tasks stays out of the way.
    const meta = [`title: ${t.title ?? `T${id}x T${id}y`}`, `paths: ${JSON.stringify(t.paths ?? ['src/a.mjs'])}`, `status: ${t.status ?? 'ready'}`, ...(t.after ? [`after: ${JSON.stringify(t.after)}`] : [])];
    fs.writeFileSync(path.join(dir, 'tasks', `${id}.md`), `---\n${meta.join('\n')}\n---\n## Goal\n\n${t.goal ?? `G${id}x G${id}y`}\n`);
    if (t.done) {
      fs.mkdirSync(path.join(root, '.swarm/receipts', project, id), { recursive: true });
      fs.writeFileSync(path.join(root, '.swarm/receipts', project, id, 'w.json'), '{}');
    }
  }
  return root;
}
const lines = (tasks) => overlapWarnings(repo(tasks)).map((w) => `${path.basename(w.file, '.md')}: ${w.problem}`);

test('two open tasks on one file get one line that says which should wait', () => {
  const found = overlapWarnings(repo({ 'p/one': { paths: ['src/a.mjs', 'src/b.mjs', 'test/one.mjs'] }, 'p/two': { paths: ['src/b.mjs', 'src/a.mjs', 'test/two.mjs'] } }));
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.equal(found[0].file, path.join('.swarm/projects/p/tasks/two.md'));
  for (const text of ['p/one', 'src/a.mjs', 'src/b.mjs', 'after: one']) assert.ok(found[0].problem.includes(text), `"${found[0].problem}" does not mention ${text}`);
  assert.doesNotMatch(found[0].problem, /test\//);
});

test('every pair is named once, and following the suggestions leaves no warning and no cycle', () => {
  // "alpha" already waits for "omega", so names alone would suggest a circle through "mid".
  const tasks = { 'p/alpha': { after: ['omega'] }, 'p/mid': {}, 'p/omega': {}, 'p/zeta': {} };
  const found = lines(tasks);
  assert.equal(found.length, 5, found.join('\n')); // six pairs, one of them ordered
  for (const line of found) {
    const [, id, wait] = /^(\S+): .*after: ([a-z-]+)/.exec(line) ?? assert.fail(line);
    const task = tasks[`p/${id}`];
    task.after = [...new Set([...(task.after ?? []), wait])];
  }
  const root = repo(tasks);
  assert.deepEqual(lintRepo(root), []);
  assert.deepEqual(overlapWarnings(root), []);
});

test('a pair in a set order is silent, also through a chain', () => {
  assert.equal(lines({ 'p/one': {}, 'p/two': {} }).length, 1);
  assert.deepEqual(lines({ 'p/one': { after: ['two'] }, 'p/two': {} }), []);
  assert.deepEqual(lines({ 'p/one': { after: ['mid'] }, 'p/mid': { paths: ['docs/x.md'], after: ['two'] }, 'p/two': {} }), []);
  assert.deepEqual(lines({ 'p/one': { after: ['mid'] }, 'p/mid': { paths: ['docs/x.md'], status: 'draft', after: ['two'] }, 'p/two': {} }), []);
  // A cycle is a problem lintRepo reports; here it must only not hang.
  assert.equal(lines({ 'p/one': { after: ['two'], paths: ['x'] }, 'p/two': { after: ['one'], paths: ['y'] }, 'p/six': {}, 'p/ten': { after: ['gone'] } }).length, 1);
});

test('globs, directories, other files and tasks that are not on offer do not count', () => {
  assert.equal(lines({ 'p/one': {}, 'p/two': {} }).length, 1);
  for (const shared of ['src/*.mjs', 'src/**', 'src/', 'src/{a,b}.mjs', 'src/?.mjs']) {
    assert.deepEqual(lines({ 'p/one': { paths: [shared] }, 'p/two': { paths: [shared] } }), [], shared);
  }
  assert.deepEqual(lines({ 'p/one': { paths: ['src/**'] }, 'p/two': {} }), [], 'a glob over the file');
  assert.deepEqual(lines({ 'p/one': { paths: ['src/ab.mjs'] }, 'p/two': {} }), []);
  assert.deepEqual(lines({ 'p/one': { status: 'draft' }, 'p/two': {}, 'p/six': { status: 'blocked' }, 'p/ten': { done: true } }), []);
  assert.deepEqual(lines({ 'p/one': {}, 'q/two': {} }), [], '"after" cannot name a task of another project');
});

test('a pair that already has a warning gets no second line', () => {
  assert.equal(lines({ 'p/one': {}, 'p/two': {} }).length, 1);
  const similar = lines({ 'p/one': { title: 'Retry failed GitHub calls' }, 'p/two': { title: 'Retry failed GitHub calls' } });
  assert.equal(similar.length, 1, similar.join('\n'));
  assert.match(similar[0], /same paths and a similar goal/);
  const named = lines({ 'p/one': { goal: 'Reuse what p/two adds.' }, 'p/two': {} });
  assert.equal(named.length, 1, named.join('\n'));
  assert.match(named[0], /^one: builds on open task p\/two/);
});

test('swarm lint prints the warning and still passes', () => {
  const root = repo({ 'p/one': {}, 'p/two': {} });
  const bin = fileURLToPath(new URL('../../../../bin/swarm.mjs', import.meta.url));
  const res = spawnSync(process.execPath, [bin, 'lint'], { cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', SWARM_NO_AUTO_UPDATE: '1', SWARM_HOME: path.join(root, 'home') } });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout + res.stderr, /two\.md: .*src\/a\.mjs/);
  assert.match(res.stdout + res.stderr, /swarm lint: OK/);
});
