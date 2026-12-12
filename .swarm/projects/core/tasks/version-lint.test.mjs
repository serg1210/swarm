import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../../../../src/lint.mjs';
import { taskTemplate } from '../../../../src/task-template.mjs';
import { parseFrontmatter } from '../../../../src/util.mjs';

function repo({ tasks, milestones }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-version-lint-'));
  const dir = path.join(root, '.swarm', 'projects', 'p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }], milestones }));
  for (const [id, extra] of Object.entries(tasks)) {
    fs.writeFileSync(path.join(dir, 'tasks', `${id}.md`), `---\ntitle: "Task ${id}"\nsize: "S"\n${extra}---\nDo it.\n`);
  }
  return root;
}
const problems = (root) => lintRepo(root).map((p) => p.problem);

test('scope must be must or cut', () => {
  const root = repo({ tasks: { a: 'scope: "must"\n', b: 'scope: "cut"\n', c: '', d: 'scope: "maybe"\n' } });
  assert.deepEqual(problems(root).filter((p) => p.includes('scope')), ['scope "maybe" must be must or cut']);
});

test('a milestone may hold at most 10 tasks', () => {
  const ids = Array.from({ length: 11 }, (_, i) => `t${i}`);
  const tasks = Object.fromEntries(ids.map((id) => [id, '']));
  const ok = repo({ tasks, milestones: [{ id: '1.0', benefit: 'Something useful', tasks: ids.slice(0, 10) }] });
  assert.equal(problems(ok).filter((p) => p.includes('split it')).length, 0);
  const big = repo({ tasks, milestones: [{ id: '1.0', benefit: 'Something useful', tasks: ids }] });
  assert.ok(problems(big).includes('milestone "1.0" has 11 tasks; split it so each version ships within about a week (10 at most)'));
});

test('taskTemplate writes scope when given', () => {
  assert.equal(parseFrontmatter(taskTemplate({ title: 'X', scope: 'cut' })).meta.scope, 'cut');
  assert.equal(parseFrontmatter(taskTemplate({ title: 'X', scope: 'must' })).meta.scope, 'must');
  assert.equal('scope' in parseFrontmatter(taskTemplate({ title: 'X' })).meta, false);
  assert.throws(() => taskTemplate({ title: 'X', scope: 'later' }), RangeError);
});

test('this repository still lints clean', () => {
  const root = new URL('../../../../', import.meta.url).pathname;
  assert.deepEqual(lintRepo(root), []);
});
