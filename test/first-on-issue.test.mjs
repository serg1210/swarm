import test from 'node:test';
import assert from 'node:assert/strict';
import { GitHubBoard } from '../src/board/github.mjs';
import { previewCommand } from '../src/first.mjs';

const repo = 'Tools.team/widget'; // invalid owner
const fix = {
  id: 'trim', ref: 'demo/trim', status: 'ready', title: 'Use --runner codex for a widget',
  file: '.swarm/projects/demo/tasks/trim.md', size: 'S',
};

function fakeBoard(slug = 'Tools-team/Widget.js') {
  const board = new GitHubBoard({ repo: slug, mirror: { branch: 'stable' } });
  const logs = [];
  board.api = async (method, endpoint, body) => {
    if (method === 'GET') return logs;
    assert.equal(method, 'POST');
    const issue = { ...body, number: logs.length + 1, author_association: 'MEMBER', html_url: 'fixture' };
    logs.push(issue);
    return issue;
  };
  const sync = (tasks) => board.sync([{ id: 'demo', tasks }], new Map());
  return { sync, logs };
}

test('each new log offers the exact CLI preview once, including for third-party projects', async () => {
  const { sync, logs } = fakeBoard();
  const tasks = [fix, { ...fix, id: 'split', ref: 'demo/split', file: 'other.md' }];
  await sync(tasks);
  assert.equal(logs.length, 2);
  for (const [i, log] of logs.entries()) {
    const args = log.body.split('\n').filter(line => line.startsWith('npx '));
    assert.deepEqual(args, [previewCommand('Tools-team/Widget.js', tasks[i].ref)]);
    assert.match(log.body, /without spending quota or making a claim/);
    assert.match(log.body, /separate command/);
    assert.match(log.body, /under your GitHub account/);
  }
  assert.deepEqual(await sync(tasks), { opened: [], closed: [] });
  assert.equal(logs.length, 2);
});

test('invalid repositories and mismatched task references produce no new issues', async () => {
  for (const [slug, task] of [[repo, fix], ['owner/project', { ...fix, ref: 'other/trim' }],
    ['owner/project', { ...fix, ref: undefined }], ['owner/project', { ...fix, id: 'X', ref: 'demo/X' }]]) {
    const { sync, logs } = fakeBoard(slug);
    await assert.rejects(sync([task]));
    assert.deepEqual(logs, []);
  }
});
