import test from 'node:test';
import assert from 'node:assert/strict';
import { starterWindow } from '../src/project.mjs';
import { GitHubBoard } from '../src/board/github.mjs';
import { openTasks } from '../src/worker.mjs';
import { firstPreview } from '../src/first.mjs';

test('head starts require explicit, bounded hours on small tasks', () => {
  assert.equal(starterWindow({ size: 'S' }), null);
  for (const n of [1, 24, 48]) assert.deepEqual(starterWindow({ size: 'S', starterHours: n }), { starterHours: n });
  for (const n of [0, -1, 49, true, '2', 1.1, null, Infinity]) {
    const errors = [];
    assert.equal(starterWindow({ size: 'S', starterHours: n }, s => errors.push(s)), null);
    assert.match(errors[0], /starterHours/);
  }
  assert.equal(starterWindow({ size: 'M', starterHours: 5 }), null);
});

const starter = { ref: 'p/one', id: 'one', status: 'ready', size: 'S', paths: ['src/a'], verify: [], starterHours: 24 };
const regular = { ...starter, ref: 'p/two', id: 'two', starterHours: undefined };
const project = { id: 'p', tasks: [regular, starter], verify: [{ name: 'unit', run: 'unit' }], replication: 1, claimTtlMinutes: 20 };
const root = '/nonexistent';
const start = Date.now() - 60_000;
async function github(created) {
  const issues = [
    { title: '[swarm] p/one: spoof', author_association: 'NONE', created_at: new Date(0).toISOString() },
    ...project.tasks.map(task => ({ title: '[swarm] ' + task.ref + ': task', author_association: 'OWNER', created_at: created })),
    { title: '[swarm] p/one: duplicate', author_association: 'OWNER', created_at: new Date().toISOString() },
  ];
  const board = new GitHubBoard({ repo: 'o/r', mirror: { projects: [project], dir: root } });
  board.api = async (method, url) => {
    assert.equal(method, 'GET');
    return url.includes('/issues?') ? issues : [];
  };
  await board.claims();
  return board;
}

test('automatic picking skips starters only during the original trusted issue window', async () => {
  const board = await github(new Date(start).toISOString());
  for (const [ms, yes] of [[-1, false], [0, true], [86399999, true], [86400000, false]]) {
    assert.equal(board.reservedForFirst(starter, start + ms), yes);
  }
  for (const date of [undefined, 'bad', new Date(0).toISOString()]) {
    assert.equal((await github(date)).reservedForFirst(starter), false);
  }
  const states = (options, live = []) => openTasks([project], root, new Map(live), options).map(r => r.state);
  const auto = { automaticBoard: board };
  assert.deepEqual(states(auto), ['open', 'starter']);
  assert.deepEqual(states({}), ['open', 'open']);
  assert.deepEqual(states({ taskRef: starter.ref }), ['open']);
  assert.deepEqual(states({ automaticBoard: {} }), ['open', 'open']);
  assert.deepEqual(states(auto, [[starter.ref, [{ submitted: true }]]]), ['open', 'claimed']);
  assert.deepEqual(states({ ...auto, unpublished: new Set([starter.ref]) }), ['open', 'unpublished']);
  assert.deepEqual(states({ ...auto, rejected: new Map([[starter.ref, 99]]) }), ['open', 'stuck']);
});

test('the CLI recommends a starter before other small work', () => {
  const rows = openTasks([project], root, new Map()).map(r => ({ ...r, repo: 'o/r', base: 'a'.repeat(40) }));
  assert.equal(firstPreview(rows, () => 0).task, starter.ref);
});
