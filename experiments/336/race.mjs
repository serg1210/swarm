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
    }
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
for (let i=0; i<10; i++) for (const j of [i%2,1-i%2]) await trial(boards[j],i,!!j);
