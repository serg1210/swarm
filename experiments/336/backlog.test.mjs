import { projectGraph, beads } from './backlog.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const expected = {repo:'serg1210/swarm',repoId:1461940868,base:'609e8d3c2b3d0b118b05835772b081be91ac5cec'};
const rows = JSON.parse(readFileSync(new URL('issues.json',import.meta.url)));
const issues = [...rows,{number:900,title:'Cosmetic',state:'open'}].map(i => ({
  ...i, repoId:expected.repoId, consent:true, locked:false, labels:[], assignees:[],
  authority:({331:'claimed',332:'submitted',333:'accepted',337:'blocked'})[i.number] || 'open',
  after:({330:[331],338:[339],339:[333]})[i.number] || []
}));
const snapshot = {...expected,issues,complete:true,captured:100,tasks:[],pulls:[{number:335,title:'Refs #329',body:null}]};
test('only explicitly eligible work in reviewed dependency order', () => {
  const graph = projectGraph(snapshot,expected,100);
  assert.deepEqual(graph.ready,[339,344,343,900]);
  if (process.env.SWARM_LAB_BD === '1') {
    const result = beads(graph);
    console.log(JSON.stringify(result));
    assert.deepEqual(result.selected,graph.ready);
  }
});
test('unknown state, transfer, cycle, duplicate, stale snapshot and ambiguous links fail closed', () => {
  for (const update of [{complete:false},{pulls:[{number:10}]},{tasks:[{sourceIssue:'https://github.com/serg1210/swarm/issues/xyz/issues/1'}]},{repo:'new/name'},{repoId:1},{captured:-90000},
    {base:'a'.repeat(40)},{tasks:[{sourceIssue:'https://github.com/old/name/issues/329'}]},
    {issues:[...issues,issues[0]]},...[{after:[329]},{after:[1]},{authority:'unknown'},{repoId:2}]
      .map(x=>({issues:[{...issues[0],...x}]}))])
    assert.throws(()=>projectGraph({...snapshot,...update},expected,100));
});
