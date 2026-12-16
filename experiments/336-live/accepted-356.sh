#!/bin/sh
# Run from the root of a disposable full clone with the merge commit available.
set -eu
dir=$(mktemp -d)
trap 'git worktree remove --force "$dir/accepted" || true; rmdir "$dir"' EXIT
git worktree add --detach "$dir/accepted" c61abceb7488bd8fb128e6a81e190a09c4067dc5
cd "$dir/accepted"
test "$(git write-tree)" = "956a754cf4dbbe38e06a109e96e52f51dc8b74b7"
node --input-type=module <<'NODE'
import {readLedger} from './src/receipt.mjs';
import {leaderboard} from './src/ledger.mjs';
import assert from 'node:assert/strict';
const rows=readLedger('.'),id='788920573c4224aa';
const matching=rows.filter(x=>x.signer.id===id && x.work==='d1c65c31236bef1ba0c54da303053d3b58b7af64');
assert.equal(matching.length,1);
assert.ok(matching[0].valid);
const board=leaderboard(rows);
console.log(JSON.stringify({task:matching[0].task,valid:matching[0].valid,credit:board.workers.find(x=>x.id===id),totals:board.totals}));
NODE
node --test test/ledger-terminal-text.test.mjs
