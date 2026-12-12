import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../src/lint.mjs';

test('lintRepo flags a ready task whose paths leave nothing to edit', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-empty-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), '{"name":"P","paths":["src/**"],"verify":[{"name":"t","run":"true"}]}');
  const lint = (fields) => {
    fs.writeFileSync(path.join(dir, 'tasks/a.md'), `---\ntitle: T\n${fields}\n---\nBody\n`);
    return lintRepo(root);
  };
  const bad = ['paths: []', 'status: ready\npaths: []', 'paths: false', 'paths: null', 'paths: "src/**"', 'paths: {}', 'paths: [""]', 'paths: ["  "]', 'paths: ["src/**", 2]', 'paths: [null]'];
  for (const fields of bad) {
    const problems = lint(fields);
    assert.equal(problems.length, 1, `${fields}\n${JSON.stringify(problems)}`);
    assert.equal(problems[0].file, '.swarm/projects/p/tasks/a.md');
    assert.match(problems[0].problem, /paths/);
  }
  const good = ['', 'paths: ["src/**"]', 'paths: ["src/a.mjs", "test/**"]', 'status: draft\npaths: []', 'status: blocked\npaths: []', 'status: draft\npaths: null'];
  for (const fields of good) assert.deepEqual(lint(fields), [], fields);
});

test('lintRepo still flags protected paths alongside the empty-paths check', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-empty-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), '{"name":"P","verify":[{"name":"t","run":"true"}]}');
  fs.writeFileSync(path.join(dir, 'tasks/ci.md'), '---\ntitle: T\npaths: [".github/**"]\n---\nBody\n');
  const problems = lintRepo(root);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.match(problems[0].problem, /protects/);
});
