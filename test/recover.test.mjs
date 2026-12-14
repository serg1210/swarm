import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { receiptTasks, recheck } from '../src/recover.mjs';

const receipt = (ref) => `.swarm/receipts/${ref}/w1.json`;

test('receiptTasks names the tasks whose receipts a commit added, and nothing else', () => {
  assert.deepEqual(receiptTasks([receipt('core/b'), receipt('core/a'), '.swarm/receipts/core/a/w2.json', 'src/a.mjs', '.swarm/receipts/core/x.json', '.swarm/receipts/core/../a/w.json']), ['core/a', 'core/b']);
});

test('recheck keeps "when did it break" apart from "what broke it"', async () => {
  const at = (results) => {
    const calls = [];
    return { calls, verifyAt: async (commit, tasks, own) => (calls.push([commit, own]), results[commit]) };
  };
  const input = { added: [receipt('core/a')], head: 'H', parent: 'P' };

  const none = at({});
  assert.deepEqual(await recheck({ ...input, added: ['src/a.mjs'], ...none }), { verdict: 'not-a-submission', tasks: [] });
  assert.deepEqual(none.calls, [], 'nothing runs for a commit that merged no task');

  const fine = at({ H: { ok: true } });
  assert.equal((await recheck({ ...input, ...fine })).verdict, 'passing');
  assert.deepEqual(fine.calls, [['H', true]], 'a passing branch is not checked twice');

  const broke = at({ H: { ok: false, failure: 'boom' }, P: { ok: true } });
  assert.deepEqual(await recheck({ ...input, ...broke }), { verdict: 'regressed', tasks: ['core/a'], failure: 'boom' });
  // The task's own test cannot have passed before its change, so the earlier commit runs without it.
  assert.deepEqual(broke.calls, [['H', true], ['P', false]]);

  const old = at({ H: { ok: false, failure: 'boom' }, P: { ok: false, failure: 'boom' } });
  assert.equal((await recheck({ ...input, ...old })).verdict, 'already-failing', 'a merge onto a failing branch is not blamed');
});

test('swarm recover: exit 3 only for the merge that broke the branch', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-recover-test-')));
  const env = { ...process.env, NO_COLOR: '1', SWARM_HOME: path.join(tmp, 'home'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const repo = path.join(tmp, 'repo');
  const sh = (cmd, args) => {
    const r = spawnSync(cmd, args, { cwd: repo, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
  };
  const commit = (message) => (sh('git', ['add', '-A']), sh('git', ['commit', '-q', '-m', message]), sh('git', ['rev-parse', 'HEAD']));
  const recover = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url)), 'recover', '--unsafe-no-sandbox', ...args], { cwd: repo, env, encoding: 'utf8' });
  try {
    fs.mkdirSync(repo);
    sh('git', ['init', '-q', '-b', 'main']);
    write('.swarm/projects/demo/project.json', JSON.stringify({ verify: [{ name: 'check', run: 'node check.mjs' }] }));
    write('.swarm/projects/demo/tasks/one.md', '---\ntitle: One\n---\nDo one.\n');
    write('.swarm/projects/demo/tasks/two.md', '---\ntitle: Two\n---\nDo two.\n');
    write('check.mjs', "import fs from 'node:fs';\nif (fs.existsSync('broken')) { console.log('broken is here'); process.exit(1); }\n");
    const base = commit('base');
    write('notes.md', 'A change that is not a submission.\n');
    commit('notes');
    assert.match(recover().stdout, /merged no Swarm submission/);

    write('broken', '');
    write(receipt('demo/one'), '{}');
    const bad = commit('merge one');
    const first = recover();
    assert.equal(first.status, 3, first.stdout + first.stderr);
    assert.match(first.stdout + first.stderr, /demo\/one: the checks passed before this merge and fail after it/);
    assert.match(first.stdout + first.stderr, /broken is here/);
    assert.match(first.stdout, new RegExp(`git revert ${bad}`));

    write(receipt('demo/two'), '{}');
    commit('merge two');
    const second = recover();
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.match(second.stdout + second.stderr, /failed before demo\/two was merged too/);
    assert.equal(recover('--head', bad).status, 3, 'the earlier merge is still the one to give back');
    assert.equal(recover('--head', base).status, 0);
    // A commit that brings a whole project with it broke nothing that ran before.
    write('.swarm/projects/fresh/project.json', JSON.stringify({ verify: [{ name: 'never', run: 'false' }] }));
    write('.swarm/projects/fresh/tasks/a.md', '---\ntitle: A\n---\nDo a.\n');
    write(receipt('fresh/a'), '{}');
    commit('a new project and a receipt at once');
    const fresh = recover();
    assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
    assert.match(fresh.stdout + fresh.stderr, /Not blamed on this merge/);
    assert.equal(sh('git', ['worktree', 'list']).split('\n').length, 1, 'no worktree is left behind');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
