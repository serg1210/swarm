#!/bin/sh
# From a disposable full clone containing the merge commit, run this file with sh.
set -eu
merge=6d5920f314afc60897551b8d54b7c9d545ef561c
base=cc067fc945eaa146f6bd2a1cdd863f89752de79a
head=92d32123bda8b368bcdd907700b0033c5a0760ef
tree=3cd57f2db3cd89eeb3d0f8344a3413261cce1d87
test "$(git rev-parse "$merge^1")" = "$base"
test "$(git rev-parse "$merge^2")" = "$head"
test "$(git rev-parse "$merge^{tree}")" = "$tree"
test "$(git rev-parse "$head^{tree}")" = "$tree"
root=$(mktemp -d)
trap 'git worktree remove --force "$root/merged" || true; git worktree remove --force "$root/base" || true; rmdir "$root"' EXIT
git worktree add --quiet --detach "$root/base" "$base"
git worktree add --quiet --detach "$root/merged" "$merge"
(
  cd "$root/base"
  node --input-type=module <<'NODE'
import {checkSubmission} from './src/receipt.mjs';
import {loadProjects} from './src/project.mjs';
import assert from 'node:assert/strict';
const result=await checkSubmission(process.cwd(),{base:'cc067fc945eaa146f6bd2a1cdd863f89752de79a',head:'92d32123bda8b368bcdd907700b0033c5a0760ef',projects:loadProjects(process.cwd())});
assert.ok(result.ok, JSON.stringify(result.problems));
assert.equal(result.work,'71f094879d58175e1ad55f1ee1af1a64f4bbe64c');
NODE
)
(
  cd "$root/merged"
  node --input-type=module <<'NODE'
import {readLedger} from './src/receipt.mjs';
import {leaderboard} from './src/ledger.mjs';
import assert from 'node:assert/strict';
const id='788920573c4224aa';
const rows=readLedger('.'),matches=rows.filter(r=>r.project==='core'&&r.task==='issue-359');
assert.equal(matches.length,1);
const [item]=matches;
assert.equal(item.work,'71f094879d58175e1ad55f1ee1af1a64f4bbe64c');
assert.equal(item.signer.id,id);
assert.equal(item.valid,true);
assert.deepEqual(item.usage,{});
const stats=x=>leaderboard(x).workers.find(r=>r.id===id);
const before=stats(rows.filter(r=>r!==item)),after=stats(rows);
assert.equal(after.tasks-before.tasks,1);
assert.equal(after.linesChanged-before.linesChanged,5);
console.log(JSON.stringify({before,after,invalid:leaderboard(rows).totals.invalidReceipts}));
NODE
  node --test .swarm/projects/core/tasks/issue-359.test.mjs
)
