import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(),'runtime-guard-'));
process.env.SWARM_HOME = home;
test.after(() => fs.rmSync(home,{recursive:true,force:true}));
const { noteFailure, bindBase } = await import('../src/retry-budget.mjs');
const { openTasks } = await import('../src/worker.mjs');
const { tapFailures } = await import('../src/verify.mjs');

test('distinct assertion diagnostics, replay, infrastructure and revision changes', () => {
  const mirror = {dir:home,base:'a'.repeat(40)};
  const task = {id:'a',ref:'core/a',status:'ready'};
  const project = {id:'core',replication:1,tasks:[task,{...task,id:'b',ref:'core/b'}]};
  const states = () => openTasks(bindBase([project],mirror.base),home,new Map()).map(r=>r.state);
  const error = name => ({name:'unit',run:'node --test',exit:1,
    failures:tapFailures("not ok 1 - "+name+"\n  ---\n  code: 'ERR_ASSERTION'\n  ...")});
  assert.deepEqual(states(),['open','open']);
  assert.equal(noteFailure(mirror,task,error('private'), 'id',1),false);
  assert.equal(noteFailure(mirror,task,error('private'), 'id',1),false);
  assert.equal(noteFailure(mirror,task,error('other'), 'id',2),false);
  assert.equal(noteFailure(mirror,task,{...error('private'),exit:124},'id',3),false);
  assert.equal(noteFailure(mirror,task,error('private'),'new run',1),true);
  assert.deepEqual(states(),['parked','open']);
  mirror.base = 'b'.repeat(40);
  assert.deepEqual(states(),['open','open']);
});

test('clipped diagnostics never count as matching repairs', () => {
  const mirror = {dir:home,base:'c'.repeat(40)};
  const task = {ref:'core/long'};
  const failure = suffix => ({name:'unit',run:'node --test',exit:1,
    failures:tapFailures("not ok 1 - long\n  ---\n  code: 'ERR_ASSERTION'\n  actual: |-\n" +
      '    common\n'.repeat(32) + '    ' + suffix + '\n  ...')});
  assert.equal(failure('left').failures, failure('right').failures);
  assert.equal(noteFailure(mirror,task,failure('left'),'long',1),false);
  assert.equal(noteFailure(mirror,task,failure('right'),'long',2),false);
});
