import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../../../../src/lint.mjs';

test('lint catches unusable paths before a ready task reaches the board', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-paths-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), '{"name":"Demo","paths":["src/**"],"verify":[{"name":"x","run":"true"}]}');
  const lint = (fields) => {
    fs.writeFileSync(path.join(dir, 'tasks/a.md'), '---\ntitle: Do it\n' + fields + '\n---\nWork');
    return lintRepo(root).filter(x => x.file.endsWith('tasks/a.md') && /paths/i.test(x.problem));
  };
  for (const fields of ['paths: []', 'paths: false', 'paths: null', 'paths: ["  "]', 'paths: ["src/**", 2]']) assert.ok(lint(fields).length, fields);
  for (const fields of ['', 'paths: ["src/**"]', 'status: draft\npaths: []', 'status: blocked\npaths: []']) assert.deepEqual(lint(fields), []);
});
