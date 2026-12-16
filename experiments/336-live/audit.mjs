import {verifyDoc} from '../../src/identity.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const snapshot=JSON.parse(readFileSync(new URL('./signed.json',import.meta.url)));
for(const record of snapshot.submissions){
  const {receipt,work,head,checks,files}=record;
  assert.ok(verifyDoc(receipt).ok);
  assert.equal(work.sha,receipt.work);
  assert.deepEqual(work.parents,[receipt.base]);
  assert.equal(work.tree,receipt.tree);
  assert.deepEqual(head.parents,[receipt.work]);
  assert.deepEqual(head.paths,['.swarm/receipts/core/'+receipt.task+'/788920573c4224aa.json']);
  assert.deepEqual(work.paths.sort(),files.sort());
  assert.ok(receipt.verify.length>0 && receipt.verify.every(x=>x.exit===0));
  assert.equal(new Set(checks.map(([name])=>name)).size,8);
  assert.ok(checks.every(([,result])=>result==='success'));
  assert.equal(verifyDoc({...receipt,usage:{forged:true}}).ok,false);
  console.log(record.pr,head.sha,'signed submission verified');
}
console.log('Snapshot only. Check live merge, review and ledger independently.');
