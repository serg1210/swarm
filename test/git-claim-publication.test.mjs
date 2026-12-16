// The board's publication transition must be conditional on the exact grant,
// including races between the worker's final read and the server's atomic push.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitBoard } from '../src/board/git.mjs';
import { ClaimLostError } from '../src/board/claim-error.mjs';

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: {
    ...process.env, GIT_AUTHOR_NAME: 'pilot', GIT_AUTHOR_EMAIL: 'pilot@example.invalid',
    GIT_COMMITTER_NAME: 'pilot', GIT_COMMITTER_EMAIL: 'pilot@example.invalid',
  } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

const task = { ref: 'pilot/one' };
const project = { claimTtlMinutes: 60 };
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-grant-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const remote = path.join(root, 'remote.git');
  git(root, 'init', '-q', '--bare', '-b', 'main', remote);
  const seed = path.join(root, 'seed');
  git(root, 'clone', '-q', remote, seed);
  git(seed, 'commit', '--allow-empty', '-qm', 'base');
  git(seed, 'push', '-q', 'origin', 'main');
  const base = git(seed, 'rev-parse', 'HEAD');
  const worker = (id, clone) => {
    const dir = path.join(root, clone);
    git(root, 'clone', '-q', remote, dir);
    const board = new GitBoard({ mirror: { dir, base, branch: 'main' }, identity: { id } });
    const branch = board.branchFor(task);
    git(dir, 'checkout', '-qb', branch);
    fs.writeFileSync(path.join(dir, 'work.txt'), clone);
    git(dir, 'add', 'work.txt');
    git(dir, 'commit', '-qm', clone);
    return { board, branch, workDir: dir, task };
  };
  const a = worker('aaaaaaaa11111111', 'first');
  const b = worker('bbbbbbbb22222222', 'second');
  const claimRef = 'refs/swarm/claims/pilot/one';
  const refs = prefix => git(remote, 'for-each-ref', '--format=%(refname) %(objectname)', prefix);
  const grant = w => w.board.claim({ project, task });
  return { remote, a, b, claimRef, refs, grant, worker };
}

test('revoked worker cannot publish and cannot release a replacement grant', async t => {
  const { remote, a, b, claimRef, refs, grant } = setup(t);
  const old = await grant(a);
  git(remote, 'update-ref', '-d', claimRef, old.sha);
  const replacement = await grant(b);
  assert.ok(replacement);
  await assert.rejects(a.board.submit({ ...a, claim: old }), ClaimLostError);
  await a.board.release(old);
  assert.equal(refs(claimRef), `${claimRef} ${replacement.sha}`);
  assert.equal(refs('refs/heads/swarm/'), '');
  await b.board.submit({ ...b, claim: replacement });
  assert.match(refs('refs/heads/swarm/'), /bbbbbbbb/);
});

test('a re-claim by the same key is a distinct attempt', async t => {
  const { remote, a, claimRef, refs, grant, worker } = setup(t);
  const old = await grant(a);
  git(remote, 'update-ref', '-d', claimRef, old.sha);
  const later = worker('aaaaaaaa11111111', 'same-key-next');
  const replacement = await grant(later);
  assert.notEqual(old.sha, replacement.sha);
  await assert.rejects(a.board.submit({ ...a, claim: old }), ClaimLostError);
  assert.equal(refs(claimRef), `${claimRef} ${replacement.sha}`);
});

test('expired claim is refused even when no replacement has appeared', async t => {
  const { a, claimRef, refs } = setup(t);
  const old = await a.board.claim({ project: { claimTtlMinutes: 0 }, task });
  assert.ok(old);
  await assert.rejects(a.board.submit({ ...a, claim: old }), ClaimLostError);
  assert.equal(refs('refs/heads/swarm/'), '');
  assert.equal(refs(claimRef), `${claimRef} ${old.sha}`);
});

test('server revocation during atomic push cannot publish the branch', async t => {
  const { remote, a, claimRef, refs, grant } = setup(t);
  const old = await grant(a);
  const hook = path.join(remote, 'hooks', 'pre-receive');
  // Simulate the authority revoking the grant after advertisement but before
  // receive-pack locks/updates refs. The hook operates only on this temp repo.
  fs.writeFileSync(hook, `#!/bin/sh\nwhile read old new ref; do\n  if [ "$ref" = refs/heads/${a.branch} ]; then (unset GIT_QUARANTINE_PATH GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES; git update-ref -d ${claimRef} ${old.sha}); fi\ndone\n`);
  fs.chmodSync(hook, 0o755);
  await assert.rejects(a.board.submit({ ...a, claim: old }), ClaimLostError);
  assert.equal(refs('refs/heads/swarm/'), '');
  assert.equal(refs(claimRef), '');
});

test('an exact published head reconciles without overwriting or consuming another grant', async t => {
  const { remote, a, refs, grant, claimRef } = setup(t);
  const old = await grant(a);
  const first = await a.board.submit({ ...a, claim: old });
  const before = refs('refs/heads/swarm/');
  assert.ok(before);
  assert.equal(refs(claimRef), '');
  assert.deepEqual(await a.board.submit({ ...a, claim: old }), first);
  assert.equal(refs('refs/heads/swarm/'), before);
  // A different head at the same branch cannot be overwritten by the old attempt.
  git(a.workDir, 'commit', '--allow-empty', '-qm', 'changed head');
  await assert.rejects(a.board.submit({ ...a, claim: old }), ClaimLostError);
  assert.equal(refs('refs/heads/swarm/'), before);
});

test('a held session cannot publish after the authority reassigns its grant', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-held-grant-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const remote = path.join(root, 'board.git');
  const seed = path.join(root, 'seed');
  git(root, 'init', '-q', '--bare', '-b', 'main', remote);
  git(root, 'clone', '-q', remote, seed);
  const dir = path.join(seed, '.swarm/projects/pilot/tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '..', 'project.json'), JSON.stringify({
    paths: ['src/**'], claimTtlMinutes: 60, verify: [{ name: 'syntax', run: 'node --check src/one.mjs' }],
  }));
  fs.writeFileSync(path.join(dir, 'one.md'), '---\ntitle: One\npaths: ["src/one.mjs"]\n---\nChange the module.\n');
  fs.writeFileSync(path.join(dir, 'two.md'), '---\ntitle: Two\npaths: ["src/two.mjs"]\n---\nChange another module.\n');
  fs.mkdirSync(path.join(seed, 'src'));
  fs.writeFileSync(path.join(seed, 'src/one.mjs'), 'export const one = 1;\n');
  git(seed, 'add', '-A');
  git(seed, 'commit', '-qm', 'fixture');
  git(seed, 'push', '-q', 'origin', 'main');

  const bin = path.resolve(import.meta.dirname, '../bin/swarm.mjs');
  const swarm = (who, args) => {
    const r = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', env: {
      ...process.env, SWARM_HOME: path.join(root, who), SWARM_HANDLE: who,
      SWARM_UNSAFE_NO_SANDBOX: '1', SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1',
      GIT_AUTHOR_NAME: 'pilot', GIT_AUTHOR_EMAIL: 'pilot@example.invalid',
      GIT_COMMITTER_NAME: 'pilot', GIT_COMMITTER_EMAIL: 'pilot@example.invalid',
    } });
    assert.ok(r.stdout.trim(), r.stderr);
    return JSON.parse(r.stdout);
  };
  const begin = (who, task) => swarm(who, ['task', 'begin', '--repo', remote, '--task', task, '--agent', 'test']);
  const a = begin('first', 'pilot/one');
  assert.ok(a.session);
  fs.writeFileSync(path.join(a.workDir, 'src/one.mjs'), 'export const one = 2;\n');
  const hook = path.join(remote, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n');
  fs.chmodSync(hook, 0o755);
  const held = swarm('first', ['task', 'finish', '--session', a.session, '--summary', 'Verified work']);
  assert.equal(held.held, true);
  fs.rmSync(hook);
  git(remote, 'update-ref', '-d', 'refs/swarm/claims/pilot/one');
  const b = begin('second', 'pilot/one');
  assert.ok(b.session);
  const ref = git(remote, 'rev-parse', 'refs/swarm/claims/pilot/one');
  const next = begin('first', 'pilot/two');
  assert.equal(next.task, 'pilot/two');
  assert.equal(next.earlierWorkSubmitted, undefined);
  assert.equal(git(remote, 'for-each-ref', '--format=%(refname)', 'refs/heads/swarm/'), '');
  assert.equal(git(remote, 'rev-parse', 'refs/swarm/claims/pilot/one'), ref);
  assert.equal(fs.readdirSync(path.join(root, 'first', 'outbox')).length, 0);
});

test('an explicit replication allowance permits distinct workers up to the configured cap', async t => {
  const { a, b, worker, grant } = setup(t);
  const first = await grant(a);
  await a.board.submit({ ...a, claim: first });
  assert.equal(await grant(b), null);
  const replicated = { ...project, replication: 2 };
  const acquire = w => w.board.claim({ project: replicated, task });
  assert.equal(await acquire(a), null);
  const second = await acquire(b);
  assert.ok(second);
  await b.board.submit({ ...b, claim: second });
  const third = worker('cccccccc33333333', 'third');
  assert.equal(await acquire(third), null);
  assert.equal((await a.board.submissions()).length, 2);
});

test('an unavailable submission recheck releases only the just-created grant', async t => {
  const { a, grant, refs, claimRef } = setup(t);
  let checks = 0;
  a.board.submissions = async () => {
    if (++checks === 2) throw Error('submission read unavailable');
    return [];
  };
  await assert.rejects(grant(a), /submission read unavailable/);
  assert.equal(refs(claimRef), '');
});
