import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test("Report starter shortages and propose real work to maintainers", async () => {
  const api = await import('../src/refill-queue.mjs');
  assert.ok(read('src/cli.mjs').includes('./refill-queue.mjs'));
  const t={repo:'team/app',ref:'core/fix',size:'S',state:'open',claimable:true};
  const issue={number:7,state:'open',locked:false,title:'Help',assignees:[],labels:[{name:'help wanted'}]};
  const p=api.planSupply([t,t,{...t,state:'claimed',ref:'core/no'}],[issue],[],2);
  assert.deepEqual([p.count,p.shortage,p.repositories],[1,1,1]);
  assert.deepEqual(p.suggestions,[t]);
  assert.deepEqual(p.candidates,[7]);
  assert.deepEqual(api.planSupply([t],[issue],[],1).candidates,[]);
});

test('issue discovery holds canonical reservations and rejects incomplete snapshots', async t => {
  const { sourceIssues } = await import('../src/refill-queue.mjs');
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'refill-'));
  t.after(() => rmSync(dir, {recursive:true,force:true}));
  const mirror = {dir, projects:[{tasks:[{file:'draft.md'}]}]};
  const issue = {number:7,title:'Fix arithmetic'};
  const probe = (source, pulls = []) => {
    writeFileSync(join(dir, 'draft.md'), '---\nstatus: draft\n' +
      (source === undefined ? '' : 'sourceIssue: ' + JSON.stringify(source) + '\n') + '---\n');
    const board = {repo:'team/app',repoPath:'/repos/team/app',api:async (method,url) => {
      assert.equal(method,'GET');
      return url.includes('/pulls?') ? pulls : [issue];
    }};
    return sourceIssues({board, mirror});
  };
  assert.deepEqual(await probe('https://github.com/Team/App/issues/7/'), {issues:[issue],taken:[7]});
  assert.deepEqual((await probe(undefined,[{number:12,title:'Fix #7',body:null,head:{repo:{full_name:'fork/app'}}}])).taken,[7]);
  for (const pr of [{number:12}, {number:12,title:'work'}, {number:12,title:'work',body:{}}, null])
    await assert.rejects(probe(undefined,[pr]), /Invalid PR snapshot/);
  for (const source of [null, [], 'https://github.com/team/app/issues/xyz/issues/7',
    'https://github.com/old/app/issues/7','https://github.com/team/app/issues/9007199254740992'])
    await assert.rejects(probe(source));
});

test('only the Swarm presence thread is held out of issue discovery', async () => {
  const { sourceIssues } = await import('../src/refill-queue.mjs');
  const { rankIssues } = await import('../src/issue-tasks.mjs');
  for (const repo of ['Serg1210/Swarm', 'another/app']) {
    const issues = [120, 121].map(number => ({number, title:'[P0] renamed issue', state:'open',
      html_url:'https://github.com/'+repo+'/issues/'+number,
      author_association:'OWNER', labels:[], locked:false, assignees:[]}));
    const board = {repo,repoPath:'/repos/'+repo,api:async (_,url) => url.includes('/pulls?') ? [] : issues};
    const result = await sourceIssues({board,mirror:{projects:[]}});
    const expected = repo === 'another/app' ? [120,121] : [121];
    assert.deepEqual(rankIssues(result.issues, {taken:result.taken}).map(i => i.number), expected);
    assert.deepEqual(rankIssues(issues).map(i => i.number), expected);
    assert.deepEqual(rankIssues(issues.map(({html_url,...row}) => row),
      {taken:result.taken}).map(i => i.number), expected);
  }
});
