import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../src/lint.mjs';

test('lintRepo reports bad manifests and tasks, and is quiet on a missing .swarm', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-unit-'));
  assert.deepEqual(lintRepo(root), []);
  fs.mkdirSync(path.join(root, '.swarm/projects/p/tasks'), { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm/projects/p/project.json'), '{"name":"P","verify":[{"name":"t","run":"true"}],"bogus":1}');
  fs.writeFileSync(path.join(root, '.swarm/projects/p/tasks/ok.md'), '---\ntitle: T\n---\nBody\n');
  const problems = lintRepo(root);
  assert.equal(problems.length, 1);
  assert.match(problems[0].problem, /bogus/);
});

test('lintRepo flags a task whose paths the project protects, literal or glob', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-protect-'));
  fs.mkdirSync(path.join(root, '.swarm/projects/p/tasks'), { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm/projects/p/project.json'), '{"name":"P","verify":[{"name":"t","run":"true"}],"protect":["plugin/**","docs/*",5]}');
  fs.writeFileSync(path.join(root, '.swarm/projects/p/tasks/skill.md'), '---\ntitle: T\npaths: ["src/a.mjs", "plugin/skills/swarm/SKILL.md"]\n---\nBody\n');
  fs.writeFileSync(path.join(root, '.swarm/projects/p/tasks/ci.md'), '---\ntitle: T\npaths: [".github/**"]\n---\nBody\n');
  fs.writeFileSync(path.join(root, '.swarm/projects/p/tasks/fine.md'), '---\ntitle: T\npaths: ["src/**", "test/**", "docs/**"]\n---\nBody\n');
  const problems = lintRepo(root).map((p) => `${p.file}: ${p.problem}`);
  assert.equal(problems.length, 2, problems.join('\n'));
  assert.ok(problems.some((p) => /skill\.md: .*plugin\/skills\/swarm\/SKILL\.md.*protects/.test(p)));
  assert.ok(problems.some((p) => /ci\.md: .*\.github\/\*\*.*protects/.test(p)));
});
