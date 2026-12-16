import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { complete } from '../experiments/332/gate.mjs';

const digest = text => createHash('sha256').update(text).digest('hex');
const build = {commit:'a'.repeat(40),tree:'b'.repeat(40)};
const criteria = [{id:'lex',test:'tokens'},{id:'parse',test:'postfix'}];
const checks = criteria.map(({id,test})=>({...build,id,suite:digest(test),runtime:process.version,log:digest(id),ok:true}));

test('one integrated version and one complete row per required scenario', () => {
  assert.ok(complete(build,criteria,checks.toReversed()));
  for (const candidate of [[],null,[checks[0]],[checks[1],checks[1]],[...checks,checks[0]]])
    assert.equal(complete(build,criteria,candidate),false);
  for (const malformed of [[],null,[criteria[0],criteria[0]],[criteria[0],{id:'parse',test:''}]])
    assert.equal(complete(build,malformed,checks),false);
});

test('stale or mixed build, stale suite, missing log, failure and runtime change all block', () => {
  for (const patch of [{tree:'c'.repeat(40)},{commit:'d'.repeat(40)},{suite:digest('old')},
    {log:''},{ok:false},{ok:'true'},{runtime:'old'}])
    assert.equal(complete(build,criteria,[{...checks[0],...patch},checks[1]]),false);
  assert.equal(complete({...build,commit:'e'.repeat(40)},criteria,checks),false);
  assert.equal(complete(build,[criteria[0],{id:'parse',test:'new'}],checks),false);
});
