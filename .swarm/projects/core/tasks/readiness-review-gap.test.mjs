import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readiness, renderReadiness } from '../../../../src/readiness.mjs';

test('the local report distinguishes a two-reviewer task from an ordinary starter', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-gap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/demo');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name:'Demo', verify:[{ name:'tests', run:'exit 1' }],
    review:{ quorum:1, tiers:[{ paths:['src/b.js'], quorum:2 }] } }));
  for (const id of ['a','b','c']) fs.writeFileSync(path.join(dir, 'tasks', id+'.md'),
    ['---','title: Example','size: S','paths: ["src/'+id+'.js"]','---','Small change'].join('\n'));
  const report = readiness(root, 'demo', '1');
  assert.deepEqual(report.reviewGaps, [{ ref: 'demo/b', required: 2 }]);
  assert.deepEqual(report.starters, ['demo/a', 'demo/c']);
  assert.equal(report.localPass, false);
  assert.match(renderReadiness(report), /demo\/b[^\n]*2/);
  const enough = readiness(root, 'demo', '2');
  assert.deepEqual(enough.reviewGaps, []);
  assert.equal(enough.localPass, true);
});
