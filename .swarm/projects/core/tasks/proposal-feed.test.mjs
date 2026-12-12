import test from 'node:test';
import assert from 'node:assert/strict';

test("Read all pages of saved proposals and report incomplete results", async () => {
  const api = await import('../../../../site/proposal-feed.mjs');
  const read=api.readProposals, pages=[];
  const batch=Array.from({length:100},(_,i)=>({number:i+1}));
  const parse=x=>x.number>=100 ? {number:x.number} : null;
  const ok=await read(async n=>{pages.push(n);return n===1?batch:[{number:100},{number:101}]},parse);
  assert.deepEqual(pages,[1,2]);
  assert.deepEqual(ok,{records:[{number:100},{number:101}],complete:true});
  const fail=await read(async n=>{if(n===1)return batch;throw Error('rate limit')},parse);
  assert.deepEqual(fail,{records:[{number:100}],complete:false});
  assert.equal((await read(async()=>null,parse)).complete,false);
});
