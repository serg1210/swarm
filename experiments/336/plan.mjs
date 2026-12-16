// Use only trusted, local test sources. Never evaluate an issue, plan or generated command.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { issueDraft } from '../../src/issue-draft.mjs';
import { importDraft, issueSource } from '../../src/import-issue.mjs';
import { loadProject, waitsOn } from '../../src/project.mjs';
import { starterCandidates } from '../../src/starter-replenish.mjs';
import { planningInventory } from '../../src/planning-inventory.mjs';

const read = file => fs.readFileSync(file,'utf8');
const issues = JSON.parse(read(new URL('issues.json', import.meta.url)))
  .map(i => ({ ...i, locked:false, labels:[], assignees:[] }));
const repo = 'serg1210/swarm';
const snapshot = {repo,repoId:1461940868,complete:true,issues,pulls:[{number:335,title:'Refs #329',body:null}],tasks:[]};
const measure = fn => {
  const start = performance.now(), value = fn();
  return {value, ms:performance.now()-start};
};
const rows = [];
for (let i=0;i<10;i++) {
  const native = measure(() => starterCandidates(issues, [329], 10));
  const shadow = measure(() => planningInventory(snapshot).candidates.map(c => c.issue));
  assert.deepEqual(native.value, []);
  assert.equal(shadow.value[0],330);
  assert.ok(!shadow.value.includes(329));
  rows.push({native,shadow});
}
console.log(JSON.stringify({rows}));

const testRoot = '../../../../src/';
const workloads = [
  {issue:343, name:'reserved', slices:[
    {id:'filter', file:'issue-tasks', after:[], goal:'Skip locked owner issues before drafting',
      criterion:'A locked OWNER issue yields no candidate',
      check:`import test from 'node:test';
import assert from 'node:assert/strict';
import { rankIssues } from '${testRoot}issue-tasks.mjs';
test('locked',()=>assert.deepEqual(rankIssues([{number:1,title:'reserved',state:'open',
  locked:true,author_association:'OWNER',labels:[],assignees:[]}]),[]));`}
  ]},
  {issue:330, name:'compiler', slices:[
    {id:'lex',file:'lex',after:[],goal:'Tokenize decimal expressions',criterion:'Reject illegal characters and preserve decimal tokens'},
    {id:'parse',file:'parse',after:[],goal:'Emit postfix stack instructions',criterion:'Respect precedence and reject incomplete expressions'},
    {id:'compile',file:'compile',after:['lex','parse'],goal:'Compile grouped arithmetic to stack code',criterion:'Match 1000 arithmetic results and reject malformed programs'}
  ]}
];
function convert(issue, slices) {
  const seen = new Set(), files = new Set();
  return slices.map(({id,file,goal,criterion,after,check}) => {
    if (!/^[a-z][a-z0-9-]*$/.test(id) || seen.has(id) || files.has(file) ||
        !Array.isArray(after) || new Set(after).size !== after.length || !after.every(a => seen.has(a)) ||
        [goal,criterion].some(x => typeof x !== 'string' || x.trim().length < 12 || /TODO|TBD|\[.*?\]/i.test(x)) ||
        !check?.includes('assert.')) throw Error('Unresolved proposal');
    seen.add(id); files.add(file);
    const draft = issueDraft({repo,issue,title:goal,outcome:goal,goal,acceptance:[criterion],
      paths:['src/'+file+'.mjs'],testSource:check});
    const key = draft.id+'-'+id;
    const deps = after.map(x => draft.id+'-'+x);
    const markdown = draft.markdown.replace('\n---\n','\nafter: '+JSON.stringify(deps)+'\n---\n')
      .replace('/'+draft.id+'.test.mjs','/'+key+'.test.mjs');
    return {key,markdown,check};
  });
}
for (const {issue,name,slices} of workloads) {
  const source = issueSource('https://github.com/'+repo+'/issues/'+issue);
  const title = issues.find(i => i.number === issue).title;
  const baseline = measure(() => '# '+title+'\nGoal: TODO\nAcceptance: TODO');
  const native = measure(() => importDraft(source,{title,state:'open',isPR:false,html_url:source.url}));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'kit-'));
  try {
    const run = (cmd,...args) => execFileSync(cmd,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
    const kit = path.resolve(process.argv[2]);
    for (const dir of ['scripts/bash','templates']) fs.cpSync(path.join(kit,dir),path.join(cwd,'.specify',dir),{recursive:true});
    run('git','init','-q');
    const script = (s,...args) => JSON.parse(run('bash','.specify/scripts/bash/'+s+'.sh','--json',...args));
    const scaffold = measure(() => {
      script('create-new-feature','--number',String(issue),'--short-name',name,title);
      return script('setup-plan');
    });
    const {FEATURE_DIR,FEATURE_SPEC,IMPL_PLAN} = scaffold.value;
    const spec = read(FEATURE_SPEC);
    const taskPath = path.join(FEATURE_DIR,'tasks.md');
    // Negative control: can the upstream prereq check detect a placeholder plan?
    fs.copyFileSync(path.join(cwd,'.specify/templates/tasks-template.md'),taskPath);
    const placeholder = script('check-prerequisites','--require-tasks','--include-tasks');
    const tasks = slices.map((s,i) => '- [ ] T00'+(i+1)+(s.after.length?'':' [P]')+' '+s.goal+' in src/'+s.file+'.mjs');
    fs.writeFileSync(FEATURE_SPEC,spec.split('## User Scenarios')[0].replace('[FEATURE NAME]',name)
      .replace('$ARGUMENTS',title).replace('[###-feature-name]',scaffold.value.BRANCH).replace('[DATE]','2026-12-15')+
      slices.map(s => '## '+s.goal+'\n'+s.criterion).join('\n'));
    fs.writeFileSync(IMPL_PLAN,slices.map(s => s.id+' after '+JSON.stringify(s.after)).join('\n'));
    fs.writeFileSync(taskPath,tasks.join('\n'));
    script('check-prerequisites','--require-tasks','--include-tasks');
    const enriched = read(taskPath).split('\n').map((line,i) => {
      assert.equal(line,tasks[i]);
      const s = slices[i];
      return {...s,check:s.check || read(new URL('compiler/test/'+s.id+'.test.mjs',import.meta.url))
        .replaceAll('../src/',testRoot)};
    });
    const adapted = measure(() => convert(issue,enriched));
    for (const bad of [{criterion:'TODO'},{file:'../escape'},{after:['unknown']},{check:''}])
      assert.throws(() => convert(issue,[{...enriched[0],...bad}]));
    const base = path.join(cwd,'.swarm/projects/core');
    fs.mkdirSync(path.join(base,'tasks'),{recursive:true});
    fs.writeFileSync(path.join(base,'project.json'),'{}');
    for (const {key,markdown,check} of adapted.value) {
      fs.writeFileSync(path.join(base,'tasks',key+'.md'),markdown);
      fs.writeFileSync(path.join(base,'tasks',key+'.test.mjs'),check);
    }
    const project = loadProject(cwd,'core');
    assert.equal(project.tasks.length,slices.length);
    assert.ok(project.tasks.every(t => t.status==='draft' && t.paths.length===1 && t.verify.length===1));
    assert.equal(project.tasks.filter(t => !waitsOn(t,new Set())).length,issue===330?2:1);
    if (issue===330) fs.cpSync(new URL('compiler/src/',import.meta.url),path.join(cwd,'src'),{recursive:true});
    else fs.cpSync(path.resolve(process.argv[3],'src'),path.join(cwd,'src'),{recursive:true});
    if (issue===343) fs.copyFileSync(path.resolve(process.argv[3],'package.json'),path.join(cwd,'package.json'));
    for (const task of project.tasks) run(process.execPath,'--test','.swarm/projects/core/tasks/'+task.id+'.test.mjs');
    console.log(JSON.stringify({issue,templateMs:baseline.ms,nativeMs:native.ms,scaffoldMs:scaffold.ms,
      scaffoldPlaceholder:spec.includes('[FEATURE NAME]'),placeholderAccepted:!!placeholder,
      conversionMs:adapted.ms,negativeControls:4,checksPassed:project.tasks.length,contracts:adapted.value}));
  } finally { fs.rmSync(cwd,{recursive:true,force:true}); }
}
