import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'one-writer-')));
process.env.SWARM_HOME = path.join(tmp, 'home'); // read when util.mjs loads
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { openTasks } = await import('../../../../src/worker.mjs');
const { signDoc, fingerprint } = await import('../../../../src/identity.mjs');
const { receiptPath } = await import('../../../../src/project.mjs');

const task = (ref, paths, extra = {}) => ({ id: ref.split('/')[1], ref, title: ref, size: 'S', status: 'ready', paths, after: [], ...extra });
const project = (id, tasks, limits = { exclusivePaths: ['src/**'] }) => ({ id, limits, review: { quorum: 1 }, replication: 1, tasks });
const mirror = path.join(tmp, 'mirror');
fs.mkdirSync(mirror);
const claimed = { worker: 'a'.repeat(16), mine: false };
const inReview = { worker: 'b'.repeat(16), mine: true, submitted: true, number: 7 };
const states = (projects, claims, opts) => Object.fromEntries(openTasks(projects, mirror, new Map(claims), opts).map((r) => [r.task.ref, r.state]));

test('a task waits while another task that names the same file is claimed or in review', () => {
  const p = project('p', [task('p/a', ['src/a.mjs', 'test/a.test.mjs']), task('p/b', ['src/b.mjs', 'src/a.mjs']), task('p/c', ['src/c.mjs'])]);
  for (const entry of [claimed, inReview]) {
    const rows = openTasks([p], mirror, new Map([['p/a', [entry]]]));
    assert.deepEqual(rows.map((r) => r.state), ['claimed', 'waiting', 'open']);
    assert.deepEqual(rows[1].waitsFor, { task: 'p/a', path: 'src/a.mjs' });
    assert.ok(!rows[0].waitsFor && !rows[2].waitsFor);
    // Asking for one task gives the same answer as asking for all of them.
    const [only] = openTasks([p], mirror, new Map([['p/a', [entry]]]), { projectId: 'p', taskRef: 'p/b' });
    assert.equal(only.state, 'waiting');
  }
  assert.deepEqual(states([p], []), { 'p/a': 'open', 'p/b': 'open', 'p/c': 'open' }, 'nothing waits once the claim is gone');
});

test('projects of one repository share its files', () => {
  const core = project('core', [task('core/a', ['src/a.mjs'])]);
  const docs = project('docs', [task('docs/x', ['src/a.mjs'])]);
  const [row] = openTasks([core, docs], mirror, new Map([['core/a', [claimed]]]), { projectId: 'docs' });
  assert.equal(row.state, 'waiting');
  assert.deepEqual(row.waitsFor, { task: 'core/a', path: 'src/a.mjs' });
});

test('globs and files the project did not list never hold a task', () => {
  const p = project('p', [
    task('p/a', ['src/a.mjs', 'site/index.html', 'src/**', 'src/lib/', 'src/{x,y}.mjs', 'src/?.mjs']),
    task('p/shared', ['site/index.html']),
    task('p/globs', ['src/**', 'src/lib/', 'src/{x,y}.mjs', 'src/?.mjs', 'src/other.mjs']),
    task('p/nopaths', undefined),
  ]);
  assert.deepEqual(states([p], [['p/a', [claimed]]]), { 'p/a': 'claimed', 'p/shared': 'open', 'p/globs': 'open', 'p/nopaths': 'open' });
});

test('without the setting nothing waits', () => {
  const tasks = [task('p/a', ['src/a.mjs']), task('p/b', ['src/a.mjs'])];
  for (const limits of [undefined, {}, { exclusivePaths: [] }, { exclusivePaths: null }, { claimsPerWorker: 2 }]) {
    const rows = openTasks([project('p', tasks, limits === undefined ? null : limits)], mirror, new Map([['p/a', [claimed]]]));
    assert.deepEqual(rows.map((r) => r.state), ['claimed', 'open']);
    assert.ok(rows.every((r) => !('waitsFor' in r)));
  }
});

test('other states win, and a claim left on a finished task holds nothing', () => {
  const p = project('p', [
    task('p/a', ['src/a.mjs']),
    task('p/draft', ['src/a.mjs'], { status: 'draft' }),
    task('p/later', ['src/a.mjs'], { after: ['a'] }),
    task('p/hidden', ['src/a.mjs']),
    task('p/both', ['src/a.mjs']),
    task('p/next', ['src/a.mjs']),
  ]);
  const claims = [['p/a', [claimed]], ['p/both', [claimed]]];
  const opts = { unpublished: new Set(['p/hidden']) };
  assert.deepEqual(states([p], claims, opts), { 'p/a': 'claimed', 'p/draft': 'draft', 'p/later': 'blocked', 'p/hidden': 'unpublished', 'p/both': 'claimed', 'p/next': 'waiting' });

  const receipts = path.join(mirror, '.swarm/receipts/p/a');
  fs.mkdirSync(receipts, { recursive: true });
  // Only a signed receipt at its own path finishes a task.
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const signer = { id: fingerprint(publicKey), handle: 't', publicKey, privateKey: keys.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
  fs.writeFileSync(path.join(mirror, receiptPath('p', 'a', signer.id)), JSON.stringify(signDoc({ kind: 'receipt', v: 1, project: 'p', task: 'a' }, signer)));
  try {
    assert.deepEqual(states([p], [['p/a', [claimed]]], opts), { 'p/a': 'done', 'p/draft': 'draft', 'p/later': 'open', 'p/hidden': 'unpublished', 'p/both': 'open', 'p/next': 'open' });
  } finally {
    fs.rmSync(path.join(mirror, '.swarm'), { recursive: true });
  }
});

test('swarm tasks says which task and file a waiting task waits for', () => {
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null', NO_COLOR: '1' };
  const sh = (cmd, args, cwd) => {
    const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}\n${r.stderr}`);
    return r;
  };
  const seed = path.join(tmp, 'seed'), remote = path.join(tmp, 'remote.git');
  fs.mkdirSync(path.join(seed, '.swarm/projects/demo/tasks'), { recursive: true });
  fs.writeFileSync(path.join(seed, '.swarm/projects/demo/project.json'), JSON.stringify({ name: 'Demo', verify: [{ name: 't', run: 'true' }], limits: { exclusivePaths: ['src/**'] } }));
  for (const id of ['one', 'two']) fs.writeFileSync(path.join(seed, `.swarm/projects/demo/tasks/${id}.md`), `---\ntitle: Change ${id}\npaths: ["src/shared.mjs","test/${id}.test.mjs"]\n---\nBody\n`);
  sh('git', ['init', '-q', '-b', 'main'], seed);
  sh('git', ['add', '-A'], seed);
  sh('git', ['commit', '-qm', 'seed'], seed);
  // A submission for demo/one, as the plain Git board stores it, is waiting for review.
  sh('git', ['branch', 'swarm/demo/one/abcdef01'], seed);
  sh('git', ['clone', '-q', '--mirror', seed, remote], tmp);
  const swarm = (...args) => sh(process.execPath, [fileURLToPath(new URL('../../../../bin/swarm.mjs', import.meta.url)), 'tasks', '--repo', remote, ...args], tmp);
  const rows = JSON.parse(swarm('--json').stdout);
  assert.deepEqual(rows.map((r) => [r.ref, r.state]), [['demo/one', 'claimed'], ['demo/two', 'waiting']]);
  // After the row itself, one line gives the reason: this task, the one it waits for, and the file.
  const shown = swarm();
  assert.ok((shown.stdout + shown.stderr).split('\n').some((l) => l.includes('demo/two') && l.includes('demo/one') && l.includes('src/shared.mjs')));
});

test('the coordination rules describe the setting', () => {
  const doc = fs.readFileSync(new URL('../../../../docs/ARCHITECTURE.md', import.meta.url), 'utf8');
  assert.match(doc.split('## Coordination rules')[1].split('\n## ')[0], /exclusivePaths/);
});
