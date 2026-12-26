import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hallOfFame } from '../src/fame.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date('2026-12-11T18:00:00Z');
const board = {
  workers: [
    { id: 'aaaa1111', handle: 'serg1210', tasks: 3, costUsd: 0.37, linesChanged: 300, last: '2026-12-11T17:22:00Z' },
    { id: 'bbbb2222', handle: 'MariaPisnetz', tasks: 1, costUsd: 0.74, linesChanged: 80, last: '2026-11-20T10:00:00Z' },
    { id: 'cccc3333', handle: 'Serg1210', tasks: 1, costUsd: 0.006, linesChanged: 250, last: '2026-11-18T10:00:00Z' },
    { id: 'dddd4444', handle: 'bad handle!', tasks: 1, costUsd: 0.74, linesChanged: 5, last: '2026-12-10T10:00:00Z' },
    { id: 'eeee5555', handle: 'zed', tasks: 1, costUsd: 0.74, linesChanged: 5, last: '2026-12-01T10:00:00Z' },
  ],
  byProject: {
    gtm: { workers: [{ id: 'aaaa1111' }, { id: 'bbbb2222' }] },
    core: { workers: [{ id: 'cccc3333' }] },
    site: { workers: [] },
  },
};

test('one entry per person, ranked', () => {
  const f = hallOfFame(board, { now });
  assert.deepEqual(f.map((x) => [x.rank, x.handle, x.tasks]), [[1, 'serg1210', 4], [2, 'bad handle!', 1], [3, 'MariaPisnetz', 1], [4, 'zed', 1]]);
  const s = f[0];
  assert.deepEqual(s.ids, ['aaaa1111', 'cccc3333']);
  assert.equal(s.costUsd, 0.38);
  assert.equal(s.linesChanged, 550);
  assert.equal(s.last, '2026-12-11T17:22:00Z');
  assert.deepEqual(s.projects, ['core', 'gtm']);
  assert.equal(s.profile, 'https://github.com/serg1210');
  assert.equal(s.avatar, 'https://github.com/serg1210.png?size=96');
  assert.deepEqual(s.badges, ['top-contributor', 'regular', 'heavy-lifter', 'active-this-week', 'multi-project']);
});

test('badges, links and the limit', () => {
  const f = hallOfFame(board, { now });
  const by = Object.fromEntries(f.map((x) => [x.handle, x]));
  assert.equal(by['bad handle!'].profile, null);
  assert.equal(by['bad handle!'].avatar, null);
  assert.deepEqual(by['bad handle!'].badges, ['active-this-week']);
  assert.deepEqual(by.MariaPisnetz.badges, []);
  assert.deepEqual(by.MariaPisnetz.projects, ['gtm']);
  assert.deepEqual(by.zed.badges, [], 'ten days ago is not this week');
  assert.deepEqual(by.zed.projects, []);
  assert.deepEqual(hallOfFame(board, { now, limit: 2 }).map((x) => x.handle), ['serg1210', 'bad handle!']);
  assert.deepEqual(hallOfFame({ workers: [], byProject: {} }, { now }), []);
  for (const bad of ['-lead', 'trail-', 'two--dashes', 'x'.repeat(40), '']) {
    const one = hallOfFame({ workers: [{ id: 'f', handle: bad, tasks: 1, costUsd: 0, linesChanged: 0, last: '2026-01-01T00:00:00Z' }], byProject: {} }, { now })[0];
    assert.equal(one.avatar, null, bad);
  }
});

test('site-data publishes the hall of fame', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-fame-'));
  fs.mkdirSync(path.join(dir, '.swarm', 'projects', 'game', 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.swarm', 'projects', 'game', 'project.json'), JSON.stringify({ name: 'Game', verify: [{ name: 't', run: 'true' }] }));
  const data = JSON.parse(execFileSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'site-data', '--cwd', dir], { encoding: 'utf8' }));
  assert.deepEqual(data.fame, []);
});

test('Activity ranks contributors, capped, with badges, a share link and a way to join', () => {
  const html = fs.readFileSync(path.join(root, 'site', 'index.html'), 'utf8');
  const start = html.indexOf('<section id="view-activity">');
  const activity = html.slice(start, html.indexOf('<section id="start">'));
  assert.ok(start > 0);
  assert.match(activity, /<ul class="rows fame" id="fame"><\/ul>\s*<button[^>]*id="fame-more" hidden>Show more<\/button>/);
  assert.match(html, /cards\.slice\(0, S\.fameAll \? cards\.length : 8\)/);
  for (const part of ['Your name here', 'x.com/intent/tweet', 'x.badges', 'x.rank', 'x.avatar']) assert.ok(html.includes(part), part);
  // A picture and profile link need GitHub to confirm the name.
  assert.match(html, /ok && x\.avatar/);
});
