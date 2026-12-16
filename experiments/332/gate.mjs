import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const digest = text => createHash('sha256').update(text).digest('hex');
const valid = s => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s);
export const git = (cwd,...args) => execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trimEnd();
export const build = cwd => ({commit:git(cwd,'rev-parse','HEAD'),tree:git(cwd,'rev-parse','HEAD^{tree}')});

// Only trusted fixture code. This is not a sandbox or a signature verifier.
export function evaluate(cwd, inventory, sources) {
  const target = build(cwd);
  const dir = mkdtempSync(join(tmpdir(),'criteria-'));
  try {
    mkdirSync(join(dir,'src'));
    mkdirSync(join(dir,'test'));
    for (const id of sources) {
      if (!/^[a-z]+$/.test(id)) throw Error('Unsafe fixture path');
      const file = 'src/'+id+'.mjs';
      const bytes = execFileSync('git',['show',target.commit+':'+file],{cwd});
      writeFileSync(join(dir,file), bytes);
    }
    return inventory.map(({id,test}) => {
      if (!/^[a-z]+$/.test(id)) throw Error('Invalid criterion id');
      const check = 'test/'+id+'.test.mjs';
      writeFileSync(join(dir,check),test);
      let ok = true, output;
      try {
        output = execFileSync(process.execPath,['--test',check],{cwd:dir,timeout:5000,encoding:'utf8',stdio:['ignore','pipe','pipe']});
        ok = /^# pass [1-9]\d*$/m.test(output) && /^# fail 0$/m.test(output) &&
          /^# skipped 0$/m.test(output) && /^# todo 0$/m.test(output);
      } catch (e) { ok=false; output=String(e.stdout || e.message); }
      return {...target,id,suite:digest(test),ok,log:digest(output),runtime:process.version};
    });
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

// Trusted evaluator supplies evidence. A positive result never grants release permission.
export function complete(target,inventory,evidence) {
  if (!valid(target?.commit) || !valid(target?.tree) || !Array.isArray(inventory) ||
      !inventory.length || !Array.isArray(evidence) || evidence.length !== inventory.length) return false;
  const seen = new Set();
  for (const item of inventory) {
    if (!item || typeof item.id !== 'string' || !/^[a-z]+$/.test(item.id) || seen.has(item.id) ||
        typeof item.test !== 'string' || !item.test.trim()) return false;
    seen.add(item.id);
    const row = evidence.find(r => r?.id === item.id);
    if (row?.ok !== true || row.commit !== target.commit || row.tree !== target.tree ||
        row.suite !== digest(item.test) || row.runtime !== process.version ||
        typeof row.log !== 'string' || !/^[a-f0-9]{64}$/.test(row.log)) return false;
  }
  return true;
}
