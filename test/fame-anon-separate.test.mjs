import test from 'node:test';
import assert from 'node:assert/strict';
import { hallOfFame } from '../src/fame.mjs';
import { buildStats, renderStats } from '../src/stats.mjs';

const now = new Date('2026-12-11T18:00:00Z');
const worker = (id, handle, tasks) => ({ id, handle, tasks, costUsd: 0.5, linesChanged: 10, last: '2026-12-10T10:00:00Z' });
const board = {
  workers: [worker('aaaa1111', 'anon', 4), worker('bbbb2222', 'Maria', 2), worker('cccc3333', 'maria', 1), worker('dddd4444', 'anon', 1), worker('eeee5555', 'Anon', 1)],
  byProject: { core: { workers: [{ id: 'aaaa1111' }] }, gtm: { workers: [{ id: 'dddd4444' }] } },
};

test('each anonymous worker keeps its own rank, projects and badges, without a link', () => {
  const f = hallOfFame(board, { now });
  assert.deepEqual(f.map((x) => [x.rank, x.handle, x.ids, x.tasks]), [
    [1, 'anon', ['aaaa1111'], 4],
    [2, 'Maria', ['bbbb2222', 'cccc3333'], 3],
    [3, 'anon', ['dddd4444'], 1],
    [4, 'Anon', ['eeee5555'], 1],
  ]);
  assert.deepEqual(f.map((x) => x.projects), [['core'], [], ['gtm'], []]);
  assert.deepEqual(f[0].badges, ['top-contributor', 'regular', 'active-this-week']);
  assert.deepEqual(f[2].badges, ['active-this-week']);
  assert.deepEqual(f.map((x) => x.profile), [null, 'https://github.com/Maria', null, null]);
  assert.deepEqual(f.map((x) => x.avatar), [null, 'https://github.com/Maria.png?size=96', null, null]);
  assert.deepEqual(hallOfFame(board, { now, limit: 1 }).map((x) => x.ids), [['aaaa1111']]);
});

test('a handle that only starts with anon is an ordinary handle', () => {
  const [p] = hallOfFame({ workers: [worker('a', 'anon-dev', 1), worker('b', 'Anon-Dev', 1)] }, { now });
  assert.deepEqual(p.ids, ['a', 'b']);
  assert.equal(p.profile, 'https://github.com/anon-dev');
});

test('swarm stats counts only your own work when you are anonymous', () => {
  const text = (me) => renderStats(buildStats({ board, me, now }));
  assert.match(text('dddd4444'), /You: #3 of 4, 1 task,/);
  assert.match(text('ffff6666'), /You: not on the board yet/);
});
