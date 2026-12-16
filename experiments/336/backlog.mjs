import { planningInventory } from '../../src/planning-inventory.mjs';
import { issueSource } from '../../src/import-issue.mjs';
import { waitsOn } from '../../src/project.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Input is a bounded preselected fixture. Require explicit authority state for every row.
// No command strings or GitHub writes. The result can only suggest a draft.
export function projectGraph(snapshot, expected, now) {
  const { repo, repoId, base, captured, complete, issues, tasks, pulls } = snapshot;
  if (complete !== true || repo !== expected.repo || repoId !== expected.repoId ||
      base !== expected.base || !/^[a-f0-9]{40}$/.test(base) ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(captured) ||
      now < captured || now - captured > 60000 || !Array.isArray(issues) || issues.length > 100 ||
      !Array.isArray(tasks) || tasks.some(t => {
        const source = issueSource(t?.sourceIssue);
        return source.repo !== repo.toLowerCase() || source.url !== t.sourceIssue;
      }) || !Array.isArray(pulls) || pulls.some(pr => !Number.isSafeInteger(pr?.number) || pr.number < 1 ||
        typeof pr.title !== 'string' || (pr.body !== null && typeof pr.body !== 'string')))
    throw Error('Untrusted snapshot');
  const byId = new Map();
  for (const i of issues) {
    if (byId.has(i.number) || i.repoId !== repoId || !Array.isArray(i.after) ||
        !Array.isArray(i.assignees) || typeof i.locked !== 'boolean' ||
        !['open','claimed','submitted','blocked','accepted'].includes(i.authority) ||
        !Array.isArray(i.labels) || i.labels.some(l => typeof l?.name !== 'string'))
      throw Error('Unresolved issue');
    byId.set(i.number,i);
  }
  const checked = new Set(), visiting = new Set();
  function visit(id) {
    if (checked.has(id)) return;
    if (!byId.has(id) || visiting.has(id)) throw Error('Bad dependency');
    visiting.add(id);
    for (const dep of byId.get(id).after) visit(dep);
    visiting.delete(id);
    checked.add(id);
  }
  for (const id of byId.keys()) visit(id);
  const result = planningInventory({...snapshot,limit:100});
  if (result.state === 'unreachable') throw Error('Invalid inventory');
  const done = new Set(issues.filter(i => i.authority === 'accepted').map(i => i.number));
  const rows = result.candidates.flatMap(c => {
    const i = byId.get(c.issue);
    if (i.authority !== 'open' || i.consent !== true || i.assignees.length || i.assignee ||
        !c.title || i.labels.some(l => /^(blocked|claimed|submitted|completed)$/i.test(l.name.trim()))) return [];
    return [{key:c.key, id:c.issue, priority:Number(c.priority?.[1] ?? 4), after:i.after.filter(x=>!done.has(x))}];
  });
  return {rows, ready:rows.filter(r => !waitsOn(r,done)).map(r=>r.id)};
}

export function beads(graph) {
  const cwd = mkdtempSync(join(tmpdir(),'swarm-bd-'));
  const env = {HOME:cwd,PATH:process.env.PATH,BEADS_NO_DAEMON:'1'};
  const run = (cmd,...args) => execFileSync(cmd,args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const bd = (...args) => JSON.parse(run('bd',...args,'--json'));
  try {
    run('git','init','-q');
    run('bd','init','--prefix','lab','--quiet');
    const ids = new Map();
    for (const r of graph.rows) ids.set(r.id, bd('create',r.key,'-p',String(r.priority)).id);
    for (const r of graph.rows) for (const dep of r.after) {
      // Missing active prerequisite stays blocked, even if it is not an eligible issue.
      if (!ids.has(dep)) {
        const marker = bd('create','reserved:'+dep,'-p','4').id;
        run('bd','update',marker,'--status','in_progress');
        ids.set(dep,marker);
      }
      run('bd','dep','add',ids.get(r.id),ids.get(dep));
    }
    const start = performance.now();
    const ready = new Set(bd('ready','--limit','0').map(i => i.id));
    const queryMs = performance.now()-start;
    // Compare membership only. Swarm supplies the final order.
    const selected = graph.rows.filter(r => ready.has(ids.get(r.id))).map(r=>r.id);
    return {selected,queryMs};
  } finally { rmSync(cwd,{recursive:true,force:true}); }
}
