// Replay #329 against two unmodified GitBoard checkouts. No remote network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding:'utf8'}).trim();
const boards = await Promise.all(process.argv.slice(2).map(async root =>
  (await import(pathToFileURL(path.resolve(root,'src/board/git.mjs')))).GitBoard));
assert.equal(boards.length, 2);
async function trial(Board, i, candidate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilot-'));
  try {
    const start = performance.now();
    git(dir,'init','-q','--bare','origin');
    const workers = ['aaaaaaaa','bbbbbbbb'].map(id => {
      const cwd = path.join(dir,id);
      git(dir,'clone','-q','origin',id);
      return new Board({mirror:{dir:cwd},identity:{id}});
    });
    const task = {ref:'core/compiler'}, project = {claimTtlMinutes:5};
    const grants = await Promise.all(workers.map(b => b.claim({project,task})));
    assert.equal(grants.filter(Boolean).length, 1);
    const winner = grants.findIndex(Boolean), a = workers[winner], b = workers[1-winner];
    const claim = grants[winner], branch = a.branchFor(task), workDir = a.mirror.dir;
    git(workDir,'checkout','-qb',branch);
    fs.cpSync(new URL('./compiler/', import.meta.url), workDir, {recursive:true});
    git(workDir,'add','src','test');
    git(workDir,'-c','user.name=lab','-c','user.email=lab@example.invalid','commit','-qm','compiler');
    execFileSync(process.execPath,['--test'],{cwd:workDir});
    await a.release(claim);
    const replacement = await b.claim({project,task});
    assert.ok(replacement);
    let failure = null;
    try { await a.submit({workDir,branch,claim,task}); } catch (e) { failure = e.constructor.name; }
    const stale = (await b.submissions()).length;
    const preserved = git(dir,'--git-dir=origin','rev-parse',replacement.ref) === replacement.sha;
    console.log(JSON.stringify({i,candidate,winner,stale,preserved,failure,ms:performance.now()-start}));
    assert.ok(preserved);
    if (candidate) {
      assert.equal(stale,0);
      assert.equal(failure,'ClaimLostError');
      // A fence that refuses everyone is not a fix. Replay valid work twice
      // through the replacement worker, then try to acquire it again.
      const branchB = b.branchFor(task), cwd = b.mirror.dir;
      git(cwd,'fetch','-q',workDir,branch);
      git(cwd,'checkout','-qb',branchB,'FETCH_HEAD');
      execFileSync(process.execPath,['--test'],{cwd});
      const request = {workDir:cwd,branch:branchB,claim:replacement,task};
      await b.submit(request);
      const restarted = new Board({mirror:{dir:cwd},identity:b.identity});
      await restarted.submit(request);
      const submissions = await restarted.submissions();
      assert.equal(submissions.length,1);
      assert.equal(submissions[0].head,git(cwd,'rev-parse','HEAD'));
      assert.equal(await a.claim({project,task}),null);
      console.log(JSON.stringify({i,restartReplay:true,submissions:submissions.length,reclaim:false}));
    }
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
for (let i=0; i<10; i++) for (const j of [i%2,1-i%2]) await trial(boards[j],i,!!j);
