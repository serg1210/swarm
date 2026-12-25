import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readiness, renderReadiness } from '../src/readiness.mjs';

function checkout(t, verify = [{ name: 'tests', run: 'touch should-never-run' }]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'readiness-gap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/demo');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'Demo', verify,
    review: { quorum: 1, tiers: [{ paths: ['src/b.js'], quorum: 2 }, { paths: ['src/d.js'], quorum: 3 }] } }));
  const task = (id, size = 'S', status = 'ready') => fs.writeFileSync(path.join(dir, 'tasks', id + '.md'),
    ['---', 'title: Example', 'size: ' + size, 'status: ' + status, 'paths: ["src/' + id + '.js"]', '---', 'Small change'].join('\n'));
  for (const id of ['a', 'b', 'c', 'd', 'e']) task(id);
  return { root, task };
}

test('each task short of reviewers is listed in task order with its quorum', t => {
  const { root } = checkout(t);
  const one = readiness(root, 'demo', '1');
  assert.deepEqual(one.reviewGaps, [{ ref: 'demo/b', required: 2 }, { ref: 'demo/d', required: 3 }]);
  // Enough other starters remain, so a gap alone does not block the pilot.
  assert.deepEqual(one.starters, ['demo/a', 'demo/c', 'demo/e']);
  assert.deepEqual(one.blockers, []);
  assert.equal(one.localPass, true);
  assert.deepEqual(readiness(root, 'demo', '2').reviewGaps, [{ ref: 'demo/d', required: 3 }]);
  assert.deepEqual(readiness(root, 'demo', '3').reviewGaps, []);
  assert.deepEqual(readiness(root, 'demo').reviewGaps.map(g => g.required), [1, 2, 1, 3, 1]);
  assert.equal(fs.existsSync(path.join(root, 'should-never-run')), false);
});

test('drafts and larger tasks are not review gaps', t => {
  const { root, task } = checkout(t);
  task('b', 'S', 'draft');
  task('d', 'L');
  assert.deepEqual(readiness(root, 'demo', '1').reviewGaps, []);
});

test('an invalid checkout reports an empty list', t => {
  const { root } = checkout(t, []);
  const report = readiness(root, 'demo', '1');
  assert.notEqual(report.blockers.length, 0);
  assert.deepEqual(report.reviewGaps, []);
});

test('the text report gives each gap its own line', t => {
  const { root } = checkout(t);
  const lines = renderReadiness(readiness(root, 'demo', '1')).split('\n');
  assert.deepEqual(lines.slice(2, 8), ['  demo/a', '  demo/c', '  demo/e',
    '  demo/b needs 2 reviewers', '  demo/d needs 3 reviewers', 'Before public listing']);
  assert.match(renderReadiness(readiness(root, 'demo')), /^ {2}demo\/a needs 1 reviewer$/m);
});
