#!/bin/sh
# Run with both PR commits present in a disposable clone.
set -eu
dir=$(mktemp -d)
trap 'git worktree remove --force "$dir/pr" || true; rmdir "$dir"' EXIT
git worktree add --detach "$dir/pr" b047cced975f92298cbe31c1d3902293e405b0c2
for sha in b047cced975f92298cbe31c1d3902293e405b0c2 f2ece565660466e85c45e9d56ba15056cb592e0b; do
  git -C "$dir/pr" checkout -q --detach "$sha"
  if [ "$sha" = "b047cced975f92298cbe31c1d3902293e405b0c2" ]; then export EXPECTED=6; else export EXPECTED=0; fi
  (cd "$dir/pr"; node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import {buildPrompt} from './src/worker.mjs';
const project={id:'core',verify:[],protect:['test/**']};
const task={ref:'core/sample',title:'Demo',body:'Demo',paths:['src/a.mjs'],verify:[]};
const failures=[];
for(const mode of ['shell','connector']){
  for(const attemptsLeft of [1,2,3]){
    const prompt=buildPrompt({project,task,mode,attemptsLeft,session:'demo',workDir:'/demo'});
    const command=mode==='shell'?'task finish':'swarm_finish';
    const line=prompt.split('\n').find(x=>x.includes(command));
    if(!line || !/non-final failure with attempts remaining.*fix.*within scope.*(?:call|run) it again/i.test(line)) failures.push({mode,attemptsLeft});
  }
}
console.log(JSON.stringify({cases:6,failures}));
assert.equal(failures.length,Number(process.env.EXPECTED));
NODE
  )
done
