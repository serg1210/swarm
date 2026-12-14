import test from 'node:test';
import assert from 'node:assert/strict';
import { contractErrors } from '../../../../src/delivery-contract.mjs';
import { lintRepo } from '../../../../src/lint.mjs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tasks = [{ id: 'a', size: 'S' }, { id: 'b', size: 'M' }];
const contract = {
  openedAt: '2027-01-01T12:00:00Z', dueAt: '2027-01-04T12:00:00Z', url: 'https://example.org/',
  features: ['Copy checklist'], excludes: ['Posting'], after: { b: ['a'] },
  checks: [{ id: 'one', expect: 'Only this version' }, { id: 'two', expect: 'Merged rows checked' },
    { id: 'three', expect: 'Text selectable offline' }],
};
const ms = { id: 'pilot', benefit: 'Copy exact scope', tasks: ['a','b'], contract };

test('small fixed commitments, independent of revised dates and forecasts', () => {
  assert.deepEqual(contractErrors(ms, tasks), []);
  assert.deepEqual(contractErrors({ ...ms, forecast: { likely: 9 } }, tasks, ms), []);
  for (const patch of [{ checks: contract.checks.slice(1) }, { after: { a: ['b'], b: ['a'] } },
    { after: { a: ['outside'] } }, { dueAt: contract.openedAt }, { excludes: [] },
    { checks: [...contract.checks, contract.checks[0]] }, { features: ['a','b','c','d'] }]) {
    assert.ok(contractErrors({ ...ms, contract: { ...contract, ...patch } }, tasks).length);
  }
  assert.ok(contractErrors(ms, [tasks[0], { id: 'b', size: 'L' }]).length);
  assert.ok(contractErrors({ ...ms, benefit: 'Another outcome' }, tasks, ms).length);
  assert.ok(contractErrors({ ...ms, contract: { ...contract, dueAt: '2027-01-05T12:00:00Z' } }, tasks, ms).length);
});

test('the repository lint path actually consumes the optional contract', t => {
  const dir = mkdtempSync(join(tmpdir(), 'swarm-contract-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const project = join(dir, '.swarm/projects/core');
  mkdirSync(join(project, 'tasks'), { recursive: true });
  for (const {id, size} of tasks) writeFileSync(join(project, 'tasks', id + '.md'), '---\ntitle: Example\nsize: ' + size + '\n---\n\nBuild.\n');
  const run = c => {
    writeFileSync(join(project, 'project.json'), JSON.stringify({ name: 'Core', verify: [{ name: 'ok', run: 'node --version' }], milestones: [{ ...ms, contract: c }] }));
    return lintRepo(dir);
  };
  assert.deepEqual(run(undefined), []);
  assert.deepEqual(run(contract), []);
  assert.ok(run({ ...contract, checks: [] }).length);
});
