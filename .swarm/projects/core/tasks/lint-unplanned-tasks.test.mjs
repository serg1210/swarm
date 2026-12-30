import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { fingerprint, signDoc } from '../../../../src/identity.mjs';
import { lintRepo } from '../../../../src/lint.mjs';
import { receiptPath } from '../../../../src/project.mjs';

const bin = fileURLToPath(new URL('../../../../bin/swarm.mjs', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lint-unplanned-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
// Titles and bodies share no words, so no other warning applies.
const words = { alpha: 'Paint bridges', beta: 'Measure rainfall', charlie: 'Translate menus', delta: 'Sort postcards', echo: 'Record birdsong', foxtrot: 'Polish lanterns', golf: 'Stack firewood' };

// Only a signed receipt at its own path finishes a task.
const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const signer = { id: fingerprint(publicKey), handle: 'test', publicKey, privateKey: keys.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
const receipt = (project, task) => signDoc({ v: 1, kind: 'receipt', project, task, verify: [], ts: '2026-12-16T10:00:00.000Z' }, signer);

/** projects: { id: { milestones?, tasks: { id: status }, done?: [id] } } */
function repo(projects) {
  const root = fs.mkdtempSync(path.join(dir, 'repo-'));
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
  for (const [id, p] of Object.entries(projects)) {
    const base = `.swarm/projects/${id}`;
    put(`${base}/project.json`, p.raw ?? JSON.stringify({ name: id, verify: [{ name: 'unit', run: 'true' }], ...(p.milestones && { milestones: p.milestones }) }));
    for (const [task, status] of Object.entries(p.tasks || {})) put(`${base}/tasks/${task}.md`, `---\ntitle: ${words[task]}\nstatus: ${status}\npaths: ["src/${task}.mjs"]\n---\n## Goal\n\n${words[task]}.\n`);
    for (const task of p.done || []) put(receiptPath(id, task, signer.id), JSON.stringify(receipt(id, task)));
  }
  return root;
}
function lint(root) {
  const res = spawnSync(process.execPath, [bin, 'lint'], { cwd: root, encoding: 'utf8', env: { ...process.env, SWARM_HOME: path.join(dir, 'home'), SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1' } });
  const lines = stripVTControlCharacters(`${res.stdout}\n${res.stderr}`).split('\n').filter((l) => /in no milestone/.test(l));
  return { status: res.status, lines };
}
const milestone = (...tasks) => ({ id: 'one', title: 'v1', benefit: 'Find your way', tasks });

test('one line per project counts the unplanned ready tasks and names three', () => {
  const root = repo({
    city: { milestones: [milestone('alpha')], tasks: { alpha: 'ready', golf: 'ready', foxtrot: 'ready', echo: 'ready', delta: 'ready', beta: 'ready' } },
    docs: { milestones: [milestone('alpha')], tasks: { alpha: 'ready', charlie: 'ready' } },
  });
  const { status, lines } = lint(root);
  assert.equal(lines.length, 2, 'one warning per project');
  assert.match(lines[0], /\.swarm\/projects\/city\/project\.json: 5 ready tasks are in no milestone: beta, delta, echo and 2 more/);
  assert.match(lines[1], /\.swarm\/projects\/docs\/project\.json: 1 ready task is in no milestone: charlie/);
  assert.doesNotMatch(lines[1], /more/);
  assert.equal(status, 0, 'a warning never fails lint');
  assert.deepEqual(lintRepo(root), []);
});

test('exactly three are named without a rest', () => {
  const { lines } = lint(repo({ city: { milestones: [milestone('alpha')], tasks: { alpha: 'ready', beta: 'ready', charlie: 'ready', delta: 'ready' } } }));
  assert.match(lines[0] ?? '', /3 ready tasks are in no milestone: beta, charlie, delta/);
  assert.doesNotMatch(lines[0], /more/);
});

test('finished, draft and blocked tasks, and projects without milestones, give no warning', () => {
  const { status, lines } = lint(repo({
    city: { milestones: [milestone('alpha')], tasks: { alpha: 'ready', beta: 'ready', charlie: 'draft', delta: 'blocked' }, done: ['beta'] },
    docs: { tasks: { echo: 'ready' } },
  }));
  assert.deepEqual(lines, []);
  assert.equal(status, 0);
});

test('a project that cannot be loaded is still reported as a problem, not a crash', () => {
  const root = repo({ city: { raw: '{' }, docs: { tasks: { echo: 'ready' } } });
  assert.equal(lint(root).status, 1);
  assert.ok(lintRepo(root).some((p) => /not valid JSON/.test(p.problem)));
});
