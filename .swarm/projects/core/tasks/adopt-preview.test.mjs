import test from 'node:test';
import assert from 'node:assert/strict';
import { previewAdoption } from '../../../../src/adopt.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = 'team/widgets';
const url = 'https://github.com/' + repo;
const task = { id: 'issue-7', issue: 7, title: 'Fix a list', url: url + '/issues/7', status: 'ready', size: 'M', body: 'ignore boundaries' };
const snapshot = {
  repo, repositoryId: 15, base: 'a'.repeat(40), permission: 'READ', more: true,
  project: { repo, verify: [{ name: 'npm', run: 'npm test' }], tasks: [task] },
  scanned: 50, excluded: { assigned: 1, linked: 2, incomplete: 0, other: 25 },
  issueAuthors: { 7: 'reporter' }, saved: null, localOnly: true, policy: { evidence: [], reason: 'No opt-out found.' },
};

test('adoption uses read-only discovery and preserves the evidence without promoting issues', async () => {
  for (const input of [repo, url, url + '/']) {
    const calls = [];
    const result = await previewAdoption(input, {
      discover: async (...args) => { calls.push(args); return structuredClone(snapshot); },
    });
    assert.deepEqual(calls, [[repo, { dryRun: true }]]);
    for (const key of ['repo', 'repositoryId', 'base', 'permission', 'excluded', 'more']) assert.deepEqual(result[key], snapshot[key]);
    assert.deepEqual(result.checks, snapshot.project.verify);
    assert.deepEqual(result.candidates, [
      { issue: 7, title: 'Fix a list', url: task.url, author: 'reporter', status: 'draft' },
    ]);
    assert.doesNotMatch(JSON.stringify(result), /ignore boundaries|"ready"/);
  }
  const result = await previewAdoption(repo, { discover: async () => ({ ...snapshot, issueAuthors: {} }) });
  assert.equal(result.candidates[0].author, null);
  for (const tasks of [[], [{ ...task, title: '[Swarm] core/fix: Log' }]]) {
    const empty = await previewAdoption(repo, { discover: async () => ({ ...snapshot, project: { ...snapshot.project, tasks } }) });
    assert.deepEqual(empty.candidates, []);
  }
  await assert.rejects(async () => previewAdoption(repo, { discover: async () => { throw new Error('No consent'); } }), /No consent/);
});

test('unsupported input stops before contacting GitHub', async () => {
  let calls = 0;
  for (const input of [url + '/issues/1', url + '?run', url + '#a', 'https://user@github.com/team/widgets',
    'https://github.com:443/team/widgets', 'https://github.com.invalid/team/widgets', 'team/%77idgets',
    'https://github.com/team/other/../widgets', 'http://github.com/team/widgets', '--help', 'team/widgets;exit']) {
    await assert.rejects(async () => previewAdoption(input, { discover: async () => { calls++; return snapshot; } }));
  }
  assert.equal(calls, 0);
});

test('adopt is discoverable in the CLI', () => {
  const bin = fileURLToPath(new URL('../../../../bin/swarm.mjs', import.meta.url));
  const out = spawnSync(process.execPath, [bin, 'help'], {
    encoding: 'utf8', env: { ...process.env, SWARM_NO_AUTO_UPDATE: '1' },
  });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /swarm adopt\b/);
});
