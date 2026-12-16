import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { GitBoard } from '../src/board/git.mjs';

test('GitBoard merges with no ambient identity and preserves configured names and email', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-merge-identity-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const key of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL',
    'EMAIL', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS']) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    delete process.env[key];
  }
  process.env.GIT_CONFIG_GLOBAL = path.join(tmp, 'empty.gitconfig');
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  for (const [id, name, email] of [['empty'], ['name', 'Maintainer'], ['both', 'Maintainer', 'm@example.invalid']]) {
    const dir = path.join(tmp, id);
    git(tmp, 'init', '-q', '-b', 'main', dir);
    git(dir, 'config', 'user.useConfigOnly', 'true');
    if (name) git(dir, 'config', 'user.name', name);
    if (email) git(dir, 'config', 'user.email', email);
    const seed = msg => git(dir, '-c', 'user.name=Seeder', '-c', 'user.email=seed@example.invalid', 'commit', '-qm', msg, '--allow-empty');
    seed('base');
    git(dir, 'clone', '--quiet', '--bare', '.', '../' + id + '.git');
    git(dir, 'remote', 'add', 'origin', '../' + id + '.git');
    const branch = 'swarm/core/demo/12345678';
    git(dir, 'checkout', '-qb', branch);
    seed('submission');
    git(dir, 'push', '-q', 'origin', branch);
    const board = new GitBoard({ mirror: { dir, branch: 'main' } });
    const [submission] = await board.submissions();
    const config = git(dir, 'config', '--local', '--list');
    assert.equal((await board.merge(submission)).where, 'main');
    assert.equal(git(dir, 'rev-parse', 'origin/main^2'), submission.head);
    assert.equal(git(dir, 'log', '-1', '--format=%cn <%ce>', 'origin/main'),
      (name || 'Swarm worker') + ' <' + (email || 'swarm-worker@users.noreply.github.com') + '>');
    assert.equal(git(dir, 'config', '--local', '--list'), config);
    assert.equal(fs.existsSync(process.env.GIT_CONFIG_GLOBAL), false);
  }
});
