import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { issueDraft } from '../src/issue-draft.mjs';
import { lintRepo } from '../src/lint.mjs';
import { loadProject, protectedGlobs } from '../src/project.mjs';
import { matchesAny, parseFrontmatter } from '../src/util.mjs';

const input = Object.freeze({
  repo: 'Org/Items', issue: 32, title: 'Keep "0" as a key', outcome: 'false',
  goal: 'Preserve zero keys.\nKeep the empty-string fallback.',
  acceptance: Object.freeze(['0 finds its item.', '"" uses the fallback.']),
  paths: Object.freeze(['src/maps_v2/by-key.cjs', 'test/maps.v2/key.test.js']),
  testSource: '  throw new Error("test source is data");\r\n\r\n',
});

test('a maintainer can inspect the proposed files and lint them before promotion', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-draft-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/core');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ verify: [{ name: 'unit', run: 'npm test' }] }));

  const draft = issueDraft(input);
  const { id, markdown, testSource } = draft;
  assert.deepEqual(draft, { id: 'issue-32', markdown, testSource: input.testSource });
  assert.deepEqual(issueDraft({ ...input, reviewer: 'somebody', reviewHours: 24, verify: ['never'], body: 'ignored' }), draft);
  const { meta, body } = parseFrontmatter(markdown);
  assert.equal(meta.sourceIssue, 'https://github.com/Org/Items/issues/32');
  assert.ok(body.includes('## Goal\n' + input.goal));
  assert.ok(body.includes('## Acceptance\n- ' + input.acceptance.join('\n- ')));
  const file = path.join(dir, 'tasks', id + '.md');
  const check = '.swarm/projects/core/tasks/' + id + '.test.mjs';
  fs.writeFileSync(file, markdown);
  fs.writeFileSync(path.join(root, check), testSource);
  const project = loadProject(root, 'core');
  const [task] = project.tasks;
  assert.equal(task.ref, 'core/issue-32');
  assert.equal(task.title, input.title);
  assert.equal(task.outcome, input.outcome);
  assert.equal(task.status, 'draft');
  assert.deepEqual(task.paths, input.paths);
  assert.deepEqual(task.verify, [{ name: 'task-1', run: 'node --test ' + check }]);
  assert.ok(matchesAny(check, protectedGlobs(project)));
  assert.ok(!matchesAny(check, task.paths));
  assert.deepEqual(lintRepo(root), []);
  fs.writeFileSync(file, markdown.replace('status: "draft"', 'status: "ready"'));
  assert.equal(loadProject(root, 'core').tasks[0].status, 'ready');
  assert.deepEqual(lintRepo(root), []);
});

test('validates all fields before rendering, including sparse lists and Unicode line breaks', () => {
  for (const key of ['repo', 'title', 'outcome', 'goal', 'testSource']) {
    for (const value of [null, 2, ['text'], ' \t ']) assert.throws(() => issueDraft({ ...input, [key]: value }));
  }
  for (const key of ['title', 'outcome']) {
    const value = 'x'.repeat(120);
    assert.equal(parseFrontmatter(issueDraft({ ...input, [key]: value }).markdown).meta[key], value);
    for (const bad of [value + 'x', 'a\u0000b', 'a\u001bb', '\ta', 'a\u202eb', 'a\u2028b', 'b\r']) {
      assert.throws(() => issueDraft({ ...input, [key]: bad }));
    }
  }
  for (const acceptance of ['text', Array(1), [true], ['a\u0085b'], ['a\u2029b'], ['a\r']]) {
    assert.throws(() => issueDraft({ ...input, acceptance }));
  }
  assert.throws(() => issueDraft({ ...input, issue: Number.MAX_SAFE_INTEGER + 1 }));
});

test('only distinct literal JavaScript files are allowed, including at the ten-file limit', () => {
  const paths = Array.from({ length: 10 }, (_, i) => 'src/v1.0/_file-' + i + '.mjs');
  assert.deepEqual(parseFrontmatter(issueDraft({ ...input, paths }).markdown).meta.paths, paths);
  for (const bad of ['src/a.js', Array(1), [null], ['src/./x.js'], ['test/.mjs'], ['src/é.js'],
    ['src/a.js/'], ['test/a.jsx'], ['tests/x.js'], ['src/ab?.js'], ['src/{x,y}.js'], ['src/abc.ts']]) {
    assert.throws(() => issueDraft({ ...input, paths: bad }));
  }
});
