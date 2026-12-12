import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lintRepo } from '../../../../src/lint.mjs';
import { milestoneProgress } from '../../../../src/milestones.mjs';

function repo(milestones) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-stage-'));
  const dir = path.join(root, '.swarm', 'projects', 'p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }], milestones }));
  fs.writeFileSync(path.join(dir, 'tasks', 'a.md'), '---\ntitle: "A"\nsize: "S"\n---\nDo it.\n');
  return root;
}
const problems = (milestones) => lintRepo(repo(milestones)).map((p) => p.problem);

test('valid stages and demo links pass', () => {
  for (const stage of ['playable', 'vertical-slice', 'alpha', 'beta', '1.0']) {
    assert.deepEqual(problems([{ id: 'm', benefit: 'Play it', tasks: ['a'], stage, demo: 'https://example.org/play' }]), []);
  }
  assert.deepEqual(problems([{ id: 'm', benefit: 'Play it', tasks: ['a'] }]), []);
});

test('other stages and demo links are reported', () => {
  assert.ok(problems([{ id: 'm', benefit: 'Play it', tasks: ['a'], stage: 'gold' }])
    .includes('milestone "m": stage must be one of playable, vertical-slice, alpha, beta, 1.0'));
  for (const demo of ['http://example.org', 'javascript:alert(1)', 'example.org', 42]) {
    assert.ok(problems([{ id: 'm', benefit: 'Play it', tasks: ['a'], demo }])
      .includes('milestone "m": demo must be an https:// address'), String(demo));
  }
});

test('milestoneProgress passes stage and demo through', () => {
  const project = {
    tasks: [{ id: 'a', ref: 'p/a', size: 'S' }],
    milestones: [{ id: 'm', benefit: 'Play it', tasks: ['a'], stage: 'alpha', demo: 'https://example.org/play' }, { id: 'n', benefit: 'More', tasks: [] }],
  };
  const [m, n] = milestoneProgress(project, () => 'open');
  assert.equal(m.stage, 'alpha');
  assert.equal(m.demo, 'https://example.org/play');
  assert.equal(n.stage, null);
  assert.equal(n.demo, null);
});
