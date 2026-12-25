import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject, protectedGlobs } from '../../../../src/project.mjs';
import { matchesAny } from '../../../../src/util.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const doc = fs.readFileSync(path.join(root, 'docs', 'ARCHITECTURE.md'), 'utf8');
const section = (title) => doc.split(/^## /m).find((part) => part.split('\n')[0].trim() === title) ?? '';
const layout = section('Layout');
const block = /```\n([\s\S]*?)```/.exec(layout)?.[1] ?? '';
const listed = block.split('\n').map((line) => line.trim().split(/\s+/)).filter((words) => words[0]);
const core = loadProject(root, 'core');

test('the adopting steps name the checks that report, not the workflow', () => {
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  // GitHub names a check after the job, so the workflow the steps say to copy gives the first name.
  const jobs = [...read('.github/workflows/swarm-verify.yml').split(/^jobs:\s*$/m)[1].matchAll(/^  ([\w-]+):\s*$/gm)].map((m) => m[1]);
  // The names `swarm adopt --require-checks` requires and the review gate publishes, without running either.
  const contexts = ['src/adopt-kit.mjs', 'src/review-status.mjs'].flatMap((file) => [...read(file).matchAll(/\bcontext\s*[:=]\s*'([\w-]+)'/g)].map((m) => m[1]));
  const checks = [...new Set([...jobs, ...contexts])];
  assert.ok(jobs.length > 0 && checks.length > jobs.length, `found only: ${checks.join(', ')}`);
  const steps = section('Adopting Swarm in another repository').replace(/\s+/g, ' ');
  const named = [...steps.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  assert.deepEqual(checks.filter((check) => !named.includes(check)), [], 'checks the steps do not name');
  assert.doesNotMatch(steps, /`swarm-verify` (status )?check/, 'swarm-verify is a workflow, not a check');
  assert.match(steps, /\(ADOPTING\.md#set-up-ci\)/);
});

test('every path in the layout exists', () => {
  assert.ok(listed.length > 10);
  for (const [name, ...words] of listed) {
    assert.ok(fs.existsSync(path.join(root, name.split('*')[0])), `${name} does not exist`);
    assert.ok(words.length > 0, `${name} has no description`);
  }
});

test('the layout covers every top-level folder', () => {
  const folders = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules').map((d) => d.name);
  const roots = new Set(listed.map(([name]) => name.split('/')[0]));
  assert.deepEqual(folders.filter((name) => !roots.has(name)), []);
});

test('the layout names every source file that needs two approvals', () => {
  const names = listed.map(([name]) => name);
  const sensitive = core.review.tiers.flatMap((tier) => tier.paths).filter((p) => p.startsWith('src/'));
  assert.ok(sensitive.length > 5);
  const covered = (p) => p.includes('*') ? names.some((name) => name.startsWith(p.split('*')[0])) : names.includes(p) || matchesAny(p, names.filter((name) => name.includes('*')));
  assert.deepEqual(sensitive.filter((p) => !covered(p)), []);
});

test('the protected files paragraph is complete', () => {
  const text = layout.replace(/```[\s\S]*?```/, '').split(/\n\s*\n/).find((part) => part.trim().startsWith('Agents do the work')) ?? '';
  const said = text.toLowerCase().replaceAll('licence', 'license');
  // The last fixed part of each glob, without extension or plural: .swarm/projects/*/tasks/** is "task".
  const names = protectedGlobs(core).map((glob) => glob.toLowerCase().split('/').filter((part) => !part.includes('*')).at(-1))
    .map((name) => (name.startsWith('.') ? name : name.replace(/\.\w+$/, '')).replace(/s$/, ''));
  const words = { review: /\breviews\b/, '.github': /\.github|workflow/, '.git': /\.git(?![a-z])/ };
  assert.deepEqual(names.filter((name) => !(words[name]?.test(said) ?? said.includes(name))), []);
});
