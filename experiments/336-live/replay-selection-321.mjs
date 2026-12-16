// From disposable clean checkouts of the two revisions in selection-321.json:
// node replay-selection-321.mjs /path/to/planner /path/to/main
// Offline replay of selection, a simulated abstention and captured planner output.
// Sends no requests, claims, approvals or submissions. Requires Git and Node 22.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';

const d=JSON.parse(fs.readFileSync(new URL('./selection-321.json',import.meta.url)));
const [planner,dir]=process.argv.slice(2).map(v=>path.resolve(v));
assert.ok(planner && dir, 'Pass planner and main checkouts');
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
assert.equal(git(dir,'rev-parse','HEAD^{tree}'),d.mainTree);
assert.equal(git(planner,'rev-parse','HEAD:src'),d.plannerSrc);
for (const cwd of [planner,dir]) assert.equal(git(cwd,'status','--porcelain'),'');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'swarm-replay-'));
process.env.SWARM_HOME=home;
try {
  const load=file=>import(pathToFileURL(path.join(planner,'src',file+'.mjs')));
  const {loadProjects}=await load('project');
  const {openTasks}=await load('worker');
  const {GitHubBoard}=await load('board/github');
  const {sourceIssues}=await load('refill-queue');
  const {rankIssues,proposeIssueTask,draftFiles}=await load('issue-tasks');
  const mirror={dir,base:git(dir,'rev-parse','HEAD'),branch:'main',projects:loadProjects(dir)};
  const project=mirror.projects.find(p=>p.id==='core');
  const board=new GitHubBoard({repo:d.repository,mirror,identity:{id:'readonly'}});
  const issues=d.issues.map(([number,title,body])=>({
    number,title,body,author_association:number===361?'NONE':'OWNER',state:'open',locked:false,
    assignees:[],labels:[],html_url:'https://github.com/'+d.repository+'/issues/'+number,
    ...(number===361?{user:{type:'Bot',login:'github-actions[bot]'}}:{})
  }));
  const links=ids=>ids.map(id=>'#'+id).join(' ');
  const pulls=d.pulls.map(([number,ref,sha,ids])=>({
    number,title:number===368?'[swarm] core/issue-340: submission':'Review',body:links(ids),
    head:{ref,sha,repo:{full_name:d.repository}}
  }));
  const closed=d.merged.map(([number,ref,merged_at,merge_commit_sha,ids])=>({
    number,title:'Merged child',body:links(ids),base:{ref},merged_at,merge_commit_sha
  }));
  board.api=async(method,url)=>{
    assert.equal(method,'GET');
    if(url.includes('/issues?'))return issues;
    if(url.includes('/pulls?state=open'))return pulls;
    if(url.includes('/pulls?state=closed'))return closed;
    throw Error('Unexpected board read '+url);
  };
  const claims=await board.claims();
  const ready=openTasks(mirror.projects,dir,claims,{projectId:project.id,
    unpublished:board.unpublished,rejected:board.rejected}).filter(r=>r.state==='open');
  assert.equal(ready.length,d.counts.readyCoreTasks);
  async function rank() {
    const {issues,taken}=await sourceIssues({board,mirror});
    return rankIssues(issues,{taken,projectId:project.id,projectIds:mirror.projects.map(p=>p.id)});
  }
  const ranked=await rank();
  assert.deepEqual(ranked.map(i=>i.number),d.ranked);
  const repo={slug:'local-replay',url:dir};
  const opts={timeoutMinutes:1,sandbox:'none'};
  const draft=(issue,runner)=>proposeIssueTask({repo,mirror,board,project,issue,runner,opts});
  const declined=await draft(ranked[0],{async runAgent(){return {ok:true}}});
  assert.equal(declined.status,'failed');
  assert.match(declined.reason,/not a concrete/);
  const repeated=await rank();
  assert.equal(repeated[0].number,228);
  // Test-only 30 minute hold. No production persistence or automatic classifier is implied.
  const now=Date.parse(d.observedUtc);
  const hold={repo:d.repository,number:228,revision:d.revision[228],until:now+30*60000};
  const pick=(time,revision=d.revision,repo=d.repository)=>repeated.find(i=>!(
    hold.repo===repo && hold.number===i.number && hold.revision===revision[i.number] && time<hold.until
  ));
  assert.equal(pick(hold.until).number,228);
  assert.equal(pick(now,{228:'updated'}).number,228);
  assert.equal(pick(now,d.revision,'other/project').number,228);
  const issue=pick(now);
  assert.equal(issue.number,321);
  const files=draftFiles(project.id,issue.number);
  let observed;
  const runner={async runAgent({cwd,prompt}) {
    assert.ok(prompt.includes(issue.title));
    fs.writeFileSync(path.join(cwd,files.spec),JSON.stringify(d.handoff.spec));
    fs.writeFileSync(path.join(cwd,files.test),d.handoff.check);
    return {ok:true};
  }};
  board.proposeTask=async({workDir,branch,task})=>{
    assert.equal(branch,d.handoff.branch);
    assert.equal(task.ref,d.handoff.ref);
    const md=fs.readFileSync(path.join(workDir,files.task));
    assert.equal(createHash('sha256').update(md).digest('hex'),d.handoff.markdownSha256);
    const check=spawnSync(process.execPath,['--test','--test-reporter=tap',files.test],{cwd:workDir,encoding:'utf8'});
    assert.equal(check.status,1);
    assert.match(check.stdout,/^# tests 3$/m);
    observed={assertionFailures:(check.stdout.match(/code: 'ERR_ASSERTION'/g)||[]).length,
      passed:Number(check.stdout.match(/^# pass (\d+)$/m)?.[1])};
    assert.deepEqual(observed,d.handoff.baseline);
    return {where:'offline capture only'};
  };
  assert.equal((await draft(issue,runner)).status,'proposed');
  console.log(JSON.stringify({ready:ready.length,ranked:d.ranked,repeated:repeated[0].number,
    withSimulatedHold:issue.number,afterExpiry:pick(hold.until).number,observed,githubWrites:0}));
} finally {
  fs.rmSync(home,{recursive:true,force:true});
}
