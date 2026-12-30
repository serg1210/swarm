import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const swarm = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const SENTENCE = 'This repository has no Swarm projects (.swarm/projects/*/project.json).';

/** One repository without a project, reachable by path and, through Git's URL rewriting, as github.com/acme/widgets. */
function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-no-project-next-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hub = path.join(dir, 'hub');
  const repo = path.join(hub, 'acme', 'widgets.git');
  fs.mkdirSync(repo, { recursive: true });
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 }); // present, so the GitHub path is taken; never useful
  const gitconfig = path.join(dir, 'gitconfig');
  fs.writeFileSync(gitconfig, `[user]\n\tname = t\n\temail = t@example.com\n[init]\n\tdefaultBranch = main\n[url "file://${hub}/"]\n\tinsteadOf = https://github.com/\n[protocol "file"]\n\tallow = always\n`);
  const { SWARM_REPO, SWARM_MCP_JOB, ...rest } = process.env;
  const env = { ...rest, PATH: bin + path.delimiter + process.env.PATH, HOME: dir, SWARM_HOME: path.join(dir, 'home'), SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1',
    GIT_CONFIG_GLOBAL: gitconfig, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init', '-q');
  fs.writeFileSync(path.join(repo, 'README.md'), '# Widgets\n');
  git('add', '-A');
  git('commit', '-qm', 'start');
  const run = (...args) => {
    const r = spawnSync(process.execPath, [swarm, ...args], { cwd: dir, env, encoding: 'utf8', timeout: 60_000 });
    return { code: r.status, text: r.stdout + r.stderr };
  };
  return { repo, run, git };
}

test('a GitHub repository without a project is pointed at adopt, with its own name, and at the project list', (t) => {
  const { run } = scratch(t);
  for (const command of ['first', 'tasks']) {
    const { code, text } = run(command, '--repo', 'acme/widgets');
    assert.equal(code, 1, text);
    assert.ok(text.includes(SENTENCE), text);
    assert.match(text, /swarm adopt acme\/widgets\b/);
    assert.match(text, /swarm projects\b/);
  }
});

test('a local repository without a project is told to commit the project file, and adopt is not suggested', (t) => {
  const { repo, run, git } = scratch(t);
  const at = path.join(repo, '.swarm', 'projects', 'core');
  fs.mkdirSync(path.join(at, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(at, 'project.json'), JSON.stringify({ name: 'Widgets', verify: [{ name: 'tests', run: 'true' }] }));
  fs.writeFileSync(path.join(at, 'tasks', 'one.md'), '---\ntitle: First thing\nsize: S\npaths: ["a.txt"]\n---\nDo it.\n');

  const before = run('tasks', '--repo', repo);
  assert.equal(before.code, 1, before.text);
  assert.ok(before.text.includes(SENTENCE), before.text);
  assert.match(before.text, /committed files/);
  assert.doesNotMatch(before.text, /swarm adopt/);

  // Once committed, the repository has a project and the message is gone.
  git('add', '-A');
  git('commit', '-qm', 'project');
  const after = run('tasks', '--repo', repo);
  assert.equal(after.code, 0, after.text);
  assert.ok(!after.text.includes(SENTENCE), after.text);
});
