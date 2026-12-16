// Supply separate checkouts of #342 and #345. Rotate order and use identical rows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const inputs = JSON.parse(readFileSync(new URL('issues.json',import.meta.url)));
const versions = await Promise.all(process.argv.slice(2).map(root =>
  import(pathToFileURL(resolve(root,'src/issue-tasks.mjs')))));
assert.equal(versions.length,2);
for (let i=0; i<10; i++) {
  const fixtures = inputs.map((issue,j) => ({...issue,author_association:'OWNER',locked:false,
    assignees:[],labels:[],...[
      {locked:true},{assignees:[{login:'worker'}]},{labels:['blocked']},{labels:['duplicate']},
      {labels:['submitted']},{labels:['claimed']},{state:'closed'},{labels:['invalid']},{},{}
    ][j]}));
  const rows = fixtures.slice(i).concat(fixtures.slice(0,i));
  const methods = [
    {ok:false,results:[{exit:124,failures:''}]},
    {ok:false,results:[{exit:1,failures:"not ok 1 - crash\n  code: 'ERR_TEST_FAILURE'"}]},
    {ok:false,results:[{exit:1,failures:"not ok 1 - add\n  code: 'ERR_ASSERTION'"}]},
    {ok:true,results:[]}
  ];
  for (const index of [i%2,1-i%2]) {
    const {rankIssues,checkProves} = versions[index];
    const start = performance.now();
    const picked = rankIssues(rows).map(x=>x.number);
    const proof = methods.map(checkProves);
    console.log(JSON.stringify({i,index,picked,proof,ms:performance.now()-start}));
    if (index) {
      assert.deepEqual(picked,[344,343]);
      assert.deepEqual(proof,[false,false,true,false]);
    }
  }
}
