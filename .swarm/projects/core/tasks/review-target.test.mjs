import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadProjects } from '../../../../src/project.mjs';
import { lintRepo } from '../../../../src/lint.mjs';
import { firstPreview, renderFirst } from '../../../../src/first.mjs';
import { projectSummaries } from '../../../../src/cli.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-target-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/demo');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({
    paths: ['src/app.js'], verify: [{ name: 'unit', run: 'true' }], review: { quorum: 2 },
  }));
  return { root, set(meta) {
    const fields = Object.entries(meta).map(([k, v]) => k + ': ' + JSON.stringify(v));
    fs.writeFileSync(path.join(dir, 'tasks/fix.md'), ['---', 'title: Fix', ...fields, '---', 'Fix the parser.'].join('\n'));
    const [project] = loadProjects(root);
    const [task] = project.tasks;
    const preview = firstPreview([{ state: 'open', task, project, github: 'org/lib', repo: 'org/lib', base: 'a'.repeat(40) }]);
    const [site] = projectSummaries(root, [])[0].tasks;
    assert.equal(project.review.quorum, 2);
    assert.equal(preview.task, 'demo/fix');
    return { task, preview, site };
  } };
}

test('only a complete response target travels from the task to both previews', t => {
  const { root, set } = fixture(t);
  const legacy = set({});
  assert.deepEqual(lintRepo(root), []);
  for (const row of Object.values(legacy)) {
    assert.ok(!Object.hasOwn(row, 'reviewer') && !Object.hasOwn(row, 'reviewHours'));
  }
  assert.doesNotMatch(renderFirst(legacy.preview), /response target|review target|\b(?:24|48)\s*h/i);
  for (const [reviewer, reviewHours] of [['Jo-dev7', 24], ['a'.repeat(39), 48], ['x', 24]]) {
    const rows = set({ reviewer, reviewHours });
    assert.deepEqual(lintRepo(root), []);
    for (const row of Object.values(rows)) {
      assert.equal(row.reviewer, reviewer);
      assert.equal(row.reviewHours, reviewHours);
    }
    const text = renderFirst(rows.preview);
    assert.ok(text.includes('@' + reviewer));
    assert.match(text, new RegExp(reviewHours + '\\s*h', 'i'));
    assert.equal(rows.preview.start, legacy.preview.start);
  }
});

test('lint identifies the bad field and a malformed target is never advertised', t => {
  const { root, set } = fixture(t);
  const valid = { reviewer: 'Jo-dev', reviewHours: 24 };
  for (const [key, values] of [
    ['reviewer', [undefined, null, 1, '', '@alex', 'a b', 'a--b', '-x', 'x-', 'a'.repeat(40), 'a\nb', ['alex']]],
    ['reviewHours', [undefined, null, 0, 12, 24.5, '24', true]],
  ]) {
    for (const value of values) {
      const meta = { ...valid, [key]: value };
      if (value === undefined) delete meta[key];
      const rows = set(meta);
      assert.ok(lintRepo(root).some(p => p.file.endsWith('/fix.md') && p.problem.includes(key)), JSON.stringify(meta));
      for (const row of Object.values(rows)) {
        assert.ok(!Object.hasOwn(row, 'reviewer') && !Object.hasOwn(row, 'reviewHours'));
      }
    }
  }
});
