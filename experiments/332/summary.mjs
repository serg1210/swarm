import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const raw=readFileSync(process.argv[2],'utf8').trim().split('\n').map(s=>JSON.parse(s));
const pairs = raw.filter(r=>!r.negativeControl);
const mutations = raw.filter(r=>r.negativeControl);
assert.deepEqual(mutations.map(m=>m.width),[1,2]);
for(const m of mutations) {
  assert.equal(m.narrowPassed,true);
  assert.deepEqual(m.broken.map(x=>x.ok),[false,true,false]);
}
assert.equal(pairs.length,20);
const median = values => {
  const sorted=[...values].sort((a,b)=>a-b);
  return (sorted[4]+sorted[5])/2;
};
const deltas=[],one=[],two=[];
for(let i=0;i<10;i++) {
  const pair=pairs.filter(t=>t.pair===i).sort((a,b)=>a.width-b.width);
  assert.deepEqual(pair.map(t=>t.width),[1,2]);
  for (const t of pair) {
    assert.deepEqual(t.initial,pairs[0].initial);
    assert.deepEqual(t.target,pairs[0].target);
    assert.deepEqual(t.events.map(e=>e.id),['lex','parse','compile']);
    assert.deepEqual(t.result.map(r=>r.id),['lex','parse','compile']);
    assert.ok(t.result.every((r,j)=>r.ok && r.commit===t.target.commit &&
      r.tree===t.target.tree && r.suite===pairs[0].result[j].suite));
    assert.ok(t.elapsedMs>0 && t.elapsedMs<60000);
    assert.equal(t.authorizedRelease,false);
  }
  one.push(pair[0].elapsedMs);
  two.push(pair[1].elapsedMs);
  deltas.push(pair[1].elapsedMs-pair[0].elapsedMs);
}
console.log(JSON.stringify({pairs:10,oneMedianMs:median(one),twoMedianMs:median(two),
  pairedDeltaMedianMs:median(deltas),pairedDeltaRangeMs:[Math.min(...deltas),Math.max(...deltas)],
  twoFaster:deltas.filter(d=>d<0).length,initial:pairs[0].initial,target:pairs[0].target},null,2));
