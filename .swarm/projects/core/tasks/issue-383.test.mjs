import test from 'node:test';
import assert from 'node:assert/strict';
import { GitHubBoard } from '../../../../src/board/github.mjs';
import { completedTasks, loadProject } from '../../../../src/project.mjs';
import { readLedger } from '../../../../src/receipt.mjs';

// Use real protected data and an in-memory GitHub API, as in first-on-issue.
const core = loadProject('.', 'core');
const task = id => core.tasks.find(t => t.id === id);
const maintainer = task('issue-340');
const worker = task('issue-321');
const unfinished = { ...maintainer, id: 'missing-sync-check', ref: 'core/missing-sync-check' };
const credits = () => readLedger('.').filter(r => r.project === 'core' && [maintainer.id, worker.id].includes(r.task));

async function sync(tasks) {
  const project = { ...core, tasks };
  const done = new Map([['core', completedTasks('.', 'core', tasks)]]);
  const board = new GitHubBoard({ repo: 'org/repo', mirror: { dir: '.', branch: 'main', projects: [project] } });
  const logs = tasks.map((t, i) => ({
    number: i + 1, title: '[swarm] ' + t.ref + ': ' + t.title, author_association: 'OWNER',
    html_url: 'log-' + i, state: 'open', messages: [],
  }));
  board.api = async (method, endpoint, payload) => {
    if (method === 'GET' && endpoint.startsWith('repos/org/repo/issues?')) return logs.filter(l => l.state === 'open');
    if (method === 'GET' && endpoint.startsWith('repos/org/repo/pulls?')) return [];
    const log = logs.find(l => endpoint === 'repos/org/repo/issues/' + l.number + (method === 'POST' ? '/comments' : ''));
    assert.ok(log && log.state === 'open', 'Unexpected API call ' + method + ' ' + endpoint);
    if (method === 'POST') log.messages.push(payload.body);
    else {
      assert.equal(method, 'PATCH');
      assert.deepEqual(payload, { state: 'closed' });
      log.state = 'closed';
    }
  };
  const before = await board.claims();
  const first = await board.sync([project], done);
  assert.deepEqual(await board.sync([project], done), { opened: [], closed: [] });
  assert.deepEqual(await board.claims(), before);
  return { first, logs };
}

test('retained maintainer task closes without claiming a merged volunteer submission', async () => {
  const { first, logs } = await sync([maintainer]);
  assert.deepEqual(first, { opened: [], closed: [{ ref: maintainer.ref, url: 'log-0' }] });
  assert.equal(logs[0].state, 'closed');
  assert.deepEqual(logs[0].messages, ['Done: a maintainer completed this task.']);
});

test('accepted worker task retains the verified submission message and credit', async () => {
  const before = credits();
  assert.deepEqual(before.map(r => [r.task, r.valid]), [[worker.id, true]]);
  const { first, logs } = await sync([worker]);
  assert.deepEqual(first, { opened: [], closed: [{ ref: worker.ref, url: 'log-0' }] });
  assert.equal(logs[0].state, 'closed');
  assert.deepEqual(logs[0].messages, ['Done: a verified submission for this task was merged.']);
  assert.deepEqual(credits(), before);
});

test('a blocked task without a retained check stays open', async () => {
  const { first, logs } = await sync([unfinished]);
  assert.deepEqual(first, { opened: [], closed: [] });
  assert.equal(logs[0].state, 'open');
  assert.deepEqual(logs[0].messages, []);
});
