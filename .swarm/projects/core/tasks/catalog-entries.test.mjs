import test from 'node:test';
import assert from 'node:assert/strict';

test("Give each approved project a unique repository and project key", async () => {
  const api = await import('../../../../src/catalog-entries.mjs');
  const a={repo:'A/Tools',project:'core',name:'Tools'}, b={...a,repo:'b/tools'};
  const rows=[a,b,{...a,repo:'a/tools'},{...a,project:'a/b'},{...a,repo:'x/y/z'},null];
  assert.deepEqual(api.catalogEntries({projects:rows}),[
    {repo:'a/tools',project:'core',name:'Tools',key:'a/tools#core'},
    {repo:'b/tools',project:'core',name:'Tools',key:'b/tools#core'}]);
  assert.equal(a.repo,'A/Tools');
  assert.deepEqual(api.catalogEntries({}),[]);
});
