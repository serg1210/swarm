import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../../../../bin/swarm.mjs', import.meta.url));
const hint = /swarm new-task --help/;

test('only a completed manual text merge invites a new issue', t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-next-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const remote = path.join(dir, 'upstream.git');
  const env = {
    PATH: process.env.PATH, HOME: dir, NO_COLOR: '1', SWARM_NO_AUTO_UPDATE: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const invoke = (cmd, args, extra = {}, ok = true) => {
    const r = spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', env: { ...env, ...extra }, timeout: 30000 });
    const text = r.stdout + r.stderr;
    assert.ifError(r.error);
    assert.equal(r.status === 0, ok, text);
    return text;
  };
  const git = (...args) => invoke('git', args);
  const project = path.join(dir, '.swarm/projects/orchard');
  fs.mkdirSync(path.join(project, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(project, 'project.json'), JSON.stringify({
    paths: ['*.txt'], verify: [{ name: 'check', run: 'true' }], review: { quorum: 1 },
  }));
  const tasks = ['pear', 'plum', 'apple'];
  for (const id of tasks) {
    fs.writeFileSync(path.join(project, 'tasks', id + '.md'), '---\ntitle: Example task\n---\nAdd one text file.\n');
  }
  git('init', '-q', '-b', 'main');
  git('add', '.swarm');
  git('commit', '-qm', 'seed');
  git('clone', '-q', '--bare', '.', remote);

  // The entire fixture is local. The only verify command above is the shell built-in true.
  const cli = (worker, args, mock, ok) => invoke(process.execPath,
    [bin, ...args, '--repo', remote, '--runner', 'mock', '--unsafe-no-sandbox'],
    { SWARM_HOME: path.join(dir, worker), SWARM_HANDLE: worker, SWARM_MOCK_CMD: mock }, ok);
  for (const id of tasks) {
    const ref = 'orchard/' + id;
    const merge = (options, ok) => cli('keeper', ['merge', ref, ...options], '', ok);
    const work = cli('author', ['run', '--task', ref], 'echo example > ' + id + '.txt');
    assert.ok(work.includes('Submitted ' + ref), work);
    assert.doesNotMatch(work, hint);
    if (id === 'plum') {
      const pass = cli('keeper', ['maintain'], 'echo VERDICT: APPROVE');
      assert.ok(pass.includes('Merged ' + ref), pass);
      assert.doesNotMatch(pass, hint);
      continue;
    }
    if (id === 'apple') assert.doesNotMatch(merge([], false), hint);
    cli('keeper', ['review', '--task', ref], 'echo VERDICT: APPROVE');
    if (id === 'apple') assert.doesNotMatch(merge(['--dry-run'], false), hint);
    const result = merge(id === 'pear' ? ['--json'] : [], true);
    assert.ok(result.includes('Merged ' + ref), result);
    if (id === 'pear') assert.doesNotMatch(result, hint);
    else {
      const lines = result.split('\n').filter(line => hint.test(line));
      assert.equal(lines.length, 1, result);
      assert.match(lines[0], /orchard/);
      assert.match(lines[0], /issue/i);
      assert.match(lines[0], /reviewer/i);
      assert.ok(result.indexOf(lines[0]) > result.indexOf('Merged ' + ref));
    }
  }
});
