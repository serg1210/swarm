#!/bin/sh
# From a disposable full clone containing the merge commit, run this file with sh.
set -eu
merge=b005d7a63f64107df37b8ed8cbcdc670b59c546c
base=d24b03dcff61a129c38a434efde2360803d27dc2
head=a9c885646e22b4c86438a1a517b322a60a87c6fe
tree=e87381f06dcfff4b900f527a2ca82e098be6e8c9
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
const result=await checkSubmission(process.cwd(),{base:'d24b03dcff61a129c38a434efde2360803d27dc2',head:'a9c885646e22b4c86438a1a517b322a60a87c6fe',projects:loadProjects(process.cwd())});
assert.ok(result.ok, JSON.stringify(result.problems));
assert.equal(result.work,'72e84616b48d39488dcf17ac029a27b2940033f1');
NODE
)
(
  cd "$root/merged"
  node --input-type=module <<'NODE'
import {readLedger} from './src/receipt.mjs';
import {leaderboard} from './src/ledger.mjs';
import assert from 'node:assert/strict';
const id='788920573c4224aa';
const rows=readLedger('.'),matches=rows.filter(r=>r.project==='core'&&r.task==='issue-321');
assert.equal(matches.length,1);
const [item]=matches;
assert.equal(item.work,'72e84616b48d39488dcf17ac029a27b2940033f1');
assert.equal(item.signer.id,id);
assert.equal(item.valid,true);
assert.deepEqual(item.usage,{});
const stats=x=>leaderboard(x).workers.find(r=>r.id===id);
const before=stats(rows.filter(r=>r!==item)),after=stats(rows);
assert.equal(after.tasks-before.tasks,1);
assert.equal(after.linesChanged-before.linesChanged,3);
console.log(JSON.stringify({before,after,invalid:leaderboard(rows).totals.invalidReceipts}));
NODE
  node --test .swarm/projects/core/tasks/issue-321.test.mjs
)
