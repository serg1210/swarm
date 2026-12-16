#!/bin/sh
# Run from a disposable clone on the evidence branch with all named commits fetched.
set -eu
dir=$(mktemp -d)
trap 'git worktree remove --force "$dir/pr" || true; rm -f "$dir/reduced364.json"; rmdir "$dir"' EXIT
cp experiments/336-live/reduced364.json "$dir/"
git worktree add --detach "$dir/pr" 7da25b4fa1e4ec6613b2cf5f879a22975809794f
for sha in 7da25b4fa1e4ec6613b2cf5f879a22975809794f 48be4ec0543a18feb41cf2fc1127c36ef8ebdf08; do
  git -C "$dir/pr" checkout -q --detach "$sha"
  (cd "$dir/pr"; node --input-type=module <<'NODE'
import fs from 'node:fs';
import {sourceIssues} from './src/refill-queue.mjs';
import {rankIssues} from './src/issue-tasks.mjs';
import {loadProjects} from './src/project.mjs';
const snapshot=JSON.parse(fs.readFileSync('../reduced364.json'));
const mirror={dir:process.cwd(),projects:loadProjects(process.cwd())};
const repo='serg1210/swarm',repoPath='repos/'+repo;
const parent=Object.values(snapshot)[0].find(x=>x.number===342);
parent.body=parent.body.split('\n\nMerged #345 into')[0];
const calls=[];
const board={repo,repoPath,api:async(method,path)=>{const k=path.slice(repoPath.length+1);calls.push(k);if(method!=='GET'||!snapshot[k])throw Error(k);return snapshot[k];}};
const {issues,taken}=await sourceIssues({board,mirror});
console.log(JSON.stringify({calls,held:[343,344].map(n=>taken.includes(n)),eligible:rankIssues(issues,{taken,projectId:'core',projectIds:mirror.projects.map(p=>p.id)}).map(x=>x.number)}));
NODE
  )
done
(cd "$dir/pr"; node --input-type=module <<'NODE'
import {sourceIssues} from './src/refill-queue.mjs';
const repo='team/app',sha='a'.repeat(40);
const parent={number:342,title:'Draft',body:null,head:{sha,ref:'feature',repo:{full_name:repo}}};
const child={number:345,title:'Fix #343',body:'Refs #344',updated_at:'2026-12-16T00:00:00Z',merged_at:'2026-12-16T00:00:00Z',merge_commit_sha:sha,base:{ref:'feature'}};
for(const size of [221,1001,50000]){
 let reads=0; const board={repo,repoPath:'repos/'+repo,api:async(_,path)=>{
  reads++;if(path.includes('issues?'))return []; if(path.includes('state=open'))return [parent];
  if(path.includes('base=feature'))return [child];
  const start=(Number(path.split('page=').pop())-1)*100;
  return Array.from({length:Math.min(100,size-start)},(_,i)=>i+start===size-1?child:{...child,number:i+start+1000,base:{ref:'main'}});
 }};
 try{const {taken}=await sourceIssues({board,mirror:{projects:[]}});console.log({size,reads,taken})}catch(e){console.log({size,reads,error:e.message})}
}
NODE
)
for sha in b047cced975f92298cbe31c1d3902293e405b0c2 f6e04997b33e586a5bd3de50b23af38ab55bf017 80ecf38b4ba362296653109c6905b47f534ede00; do
  git -C "$dir/pr" checkout -q --detach "$sha"
  git show 80ecf38b4ba362296653109c6905b47f534ede00:test/worker-instructions.test.mjs > "$dir/pr/test/compare-instructions.test.mjs"
  if (cd "$dir/pr"; node --test test/compare-instructions.test.mjs); then result=pass; else result=fail; fi
  echo "$sha $result"
  rm "$dir/pr/test/compare-instructions.test.mjs"
done
