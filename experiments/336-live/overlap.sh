#!/bin/sh
set -eu
# Run from a disposable full clone with PR #367 fetched at this SHA.
dir=$(mktemp -d)
trap 'git worktree remove --force "$dir/overlap" || true; rmdir "$dir"' EXIT
git worktree add --detach "$dir/overlap" e4906e3d2565bf8f6bbc3209e3b7aef3454fde75
cd "$dir/overlap"
node --input-type=module <<'NODE'
import {GitHubBoard} from './src/board/github.mjs';
import {loadProject} from './src/project.mjs';

import assert from 'node:assert/strict';
const project=loadProject(process.cwd(),'core');
const task=project.tasks.find(t=>t.id==='issue-340');
const board=new GitHubBoard({repo:'serg1210/swarm',mirror:{projects:[project]},identity:{}});
board.api=async(method,p)=>{assert.equal(method,'GET');assert.match(p,/pulls\?state=open/);return [
  {
    "number": 365,
    "state": "open",
    "title": "[swarm] core/issue-340: Respect protected paths and host retry limits in worker prompts",
    "body": "Closes #340"
  },
  {
    "number": 363,
    "state": "open",
    "title": "Render actual scoped task contract and retry budgets (#340)",
    "body": "Refs #340"
  },
  {
    "number": 362,
    "state": "open",
    "title": "Fix isolated Codex quota test PATH restoration (#353)",
    "body": ""
  },
  {
    "number": 360,
    "state": "open",
    "title": "Swarm task for #359: Sign receipts without inventing missing usage measurements",
    "body": ""
  },
  {
    "number": 358,
    "state": "open",
    "title": "Skip recruitment, structured submissions and other projects before planning",
    "body": ""
  },
  {
    "number": 356,
    "state": "open",
    "title": "[swarm] core/ledger-terminal-text: Show contributor names as plain text in the terminal",
    "body": ""
  },
  {
    "number": 355,
    "state": "open",
    "title": "Retain accepted task checks and gate exact integrated local merge tree (#332)",
    "body": ""
  },
  {
    "number": 354,
    "state": "open",
    "title": "Require explicit work intent, inspect runtime and park repeated local assertions",
    "body": ""
  },
  {
    "number": 352,
    "state": "open",
    "title": "Prototype a serialized GitHub grant and submission gate",
    "body": ""
  },
  {
    "number": 351,
    "state": "open",
    "title": "Validate integrated compiler regressions and compare one vs two GitBoard clients",
    "body": ""
  },
  {
    "number": 348,
    "state": "open",
    "title": "Preserve task and PR reservations in live empty-queue discovery",
    "body": ""
  },
  {
    "number": 347,
    "state": "open",
    "title": "Evaluate optional backlog, specification and orchestration tools and guard unresolved intake",
    "body": ""
  },
  {
    "number": 342,
    "state": "open",
    "title": "Draft a task from an eligible issue when the queue is empty",
    "body": ""
  },
  {
    "number": 341,
    "state": "open",
    "title": "feat: add fail-closed shadow planning inventory for #336",
    "body": ""
  },
  {
    "number": 335,
    "state": "open",
    "title": "Prevent stale Git-board grants from publishing submissions",
    "body": ""
  },
  {
    "number": 328,
    "state": "open",
    "title": "[swarm] core/pace-facts-singular: Say \"1 agent\" and \"about 1 hour\" in a project's pace facts",
    "body": ""
  }
]};
assert.equal(await board.claim({project,task}),null);
await assert.rejects(board.submit({project,task}),e=>e.code==='SWARM_DIRECT_OVERLAP'&&/#363.*#340/.test(e.message));
console.log('Reduced GitHub snapshot replay prevented claim and submission');
NODE
node --test test/github-board.test.mjs test/import-issue.test.mjs test/overlap-hold.test.mjs test/unit.test.mjs
