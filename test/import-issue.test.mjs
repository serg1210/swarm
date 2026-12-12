import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { issueSource, importDraft } from '../src/import-issue.mjs';
import { lintRepo } from '../src/lint.mjs';
import { loadProject } from '../src/project.mjs';
import { openTasks } from '../src/worker.mjs';

const url = 'https://github.com/Org/Repo/issues/73';
const issue = { title: 'Improve export', html_url: url, isPR: false, state: 'open' };

test('only canonical open issues can become drafts', () => {
  for (const bad of [url + '?q=1', url.replace('issues', 'pull'), url.replace('Repo', '..'), 'other', url.replace('github.com', 'example.com')]) {
    assert.throws(() => issueSource(bad));
  }
  const source = issueSource(url);
  assert.equal(source.url, url.toLowerCase());
  for (const patch of [{ isPR: true }, { state: 'closed' }, { html_url: url + '4' }, { title: '[Swarm] p/task' }]) {
    assert.throws(() => importDraft(source, { ...issue, ...patch }));
  }
});

test('preview, save once, and require maintainer edits before activating a draft', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-import-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const tasks = path.join(cwd, '.swarm/projects/p/tasks');
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(path.join(tasks, '../project.json'), JSON.stringify({ verify: [{ name: 'unit', run: 'npm test' }] }));
  const gh = path.join(cwd, 'gh');
  fs.writeFileSync(gh, '#!/bin/sh\n[ "$1 $2 $3 $4 $5 $6" = "api --hostname github.com --method GET repos/org/repo/issues/73" ] || exit 4\nprintf "%s" "$TEST_ISSUE"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: cwd + ':' + process.env.PATH, SWARM_HOME: path.join(cwd, 'home'), SWARM_NO_AUTO_UPDATE: '1',
    TEST_ISSUE: JSON.stringify({ ...issue, title: 'Title\n---\nstatus: ready\nverify: ["bad"]', body: 'never copy this' }) };
  const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
  const cli = (...args) => spawnSync(process.execPath, [bin, 'import-issue', url, '--project', 'p', ...args], { cwd, env, encoding: 'utf8' });
  const preview = cli();
  assert.equal(preview.status, 0, preview.stderr);
  assert.doesNotMatch(preview.stdout, /never copy this/);
  assert.notEqual(cli('--save-draft=false').status, 0);
  assert.deepEqual(fs.readdirSync(tasks), []);
  const saved = cli('--save-draft');
  assert.equal(saved.status, 0, saved.stderr);
  const file = path.join(tasks, issueSource(url).id + '.md');
  assert.notEqual(cli('--save-draft').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), preview.stdout);
  const project = loadProject(cwd, 'p');
  const task = project.tasks[0];
  assert.equal(openTasks([project], cwd, new Map())[0].state, 'draft');
  assert.deepEqual(task.paths, []);
  assert.deepEqual(task.verify, []);
  assert.deepEqual(lintRepo(cwd), []);
  const ready = preview.stdout.replace('status: draft', 'status: ready');
  fs.writeFileSync(file, ready);
  assert.equal(lintRepo(cwd).length, 4);
  fs.writeFileSync(file, ready.replace('paths: []', 'paths: ["src/**"]\noutcome: Export files\nverify: ["node --test"]')
    .replace('Describe the user-visible outcome in your own words.', 'Fix export.')
    .replace('Replace this line with concrete acceptance criteria.', 'Export JSON.'));
  assert.deepEqual(lintRepo(cwd), []);
  assert.equal(openTasks([loadProject(cwd, 'p')], cwd, new Map())[0].state, 'open');
  fs.renameSync(tasks, tasks + '-old');
  fs.symlinkSync(tasks + '-old', tasks);
  assert.match(cli('--save-draft').stderr, /real tasks directory/);
});
