#!/bin/sh
# From a disposable full clone containing the merge commit, run this file with sh.
set -eu
merge=ff7f5f4e2da33f8a1b232957835a061133c73b0f
base=af6b7ba27193f6c4f10416fce20a44b4f02c4965
head=0349c8c9d0006c6876fd14f40de07464bdca0c99
tree=e09060595fddc99d1c21004824d244edc4d76185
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
const result=await checkSubmission(process.cwd(),{base:'af6b7ba27193f6c4f10416fce20a44b4f02c4965',head:'0349c8c9d0006c6876fd14f40de07464bdca0c99',projects:loadProjects(process.cwd())});
assert.ok(result.ok, JSON.stringify(result.problems));
assert.equal(result.work,'eb72a54f680747a38853aa4e5588f9aa01198283');
NODE
)
(
  cd "$root/merged"
  node --input-type=module <<'NODE'
import {readLedger} from './src/receipt.mjs';
import {leaderboard} from './src/ledger.mjs';
import assert from 'node:assert/strict';
const id='788920573c4224aa';
const rows=readLedger('.'),matches=rows.filter(r=>r.project==='core'&&r.task==='issue-383');
assert.equal(matches.length,1);
const [item]=matches;
assert.equal(item.work,'eb72a54f680747a38853aa4e5588f9aa01198283');
assert.equal(item.signer.id,id);
assert.equal(item.valid,true);
assert.deepEqual(item.usage,{});
const stats=x=>leaderboard(x).workers.find(r=>r.id===id);
const before=stats(rows.filter(r=>r!==item)),after=stats(rows);
assert.equal(after.tasks-before.tasks,1);
assert.equal(after.linesChanged-before.linesChanged,5);
console.log(JSON.stringify({before,after,invalid:leaderboard(rows).totals.invalidReceipts}));
NODE
  node --test .swarm/projects/core/tasks/issue-383.test.mjs
)
