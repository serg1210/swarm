import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bar, buildStats, renderStats, statsHtml } from '../src/stats.mjs';
import { pace } from '../src/pace.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date('2026-12-11T18:00:00Z');
const board = {
  totals: { tasks: 5, workers: 3, costUsd: 1.11, invalidReceipts: 0 },
  workers: [
    { id: 'aaaa1111', handle: 'serg1210', tasks: 3, costUsd: 0.37, linesChanged: 300 },
    { id: 'bbbb2222', handle: 'MariaPisnetz', tasks: 1, costUsd: 0.74, linesChanged: 80 },
    { id: 'cccc3333', handle: 'serg1210', tasks: 1, costUsd: 0, linesChanged: 10 },
  ],
  byProject: {
    core: { hours: { '2026-12-11T09': { costUsd: 0.1, tasks: 2 }, '2026-12-04T17': { costUsd: 0.2, tasks: 1 }, '2026-12-04T19': { costUsd: 0.1, tasks: 4 } } },
    gtm: { hours: { '2026-12-10T01': { costUsd: 0.2, tasks: 1 } } },
  },
};
const projects = [
  { id: 'core', name: 'Swarm core', tasks: [{ state: 'done' }, { state: 'open' }, { state: 'open' }, { state: 'done' }] },
  { id: 'gtm', name: 'R&D <"GTM">', tasks: [] },
];

test('bar', () => {
  assert.equal(bar(0.5, 10), '█████░░░░░');
  assert.equal(bar(0), '░'.repeat(20));
  assert.equal(bar(1, 4), '████');
  assert.equal(bar(1.7, 4), '████');
  assert.equal(bar(-1, 4), '░░░░');
  assert.equal(bar(NaN, 4), '░░░░');
  assert.equal(bar(2 / 3, 3), '██░');
  assert.equal(bar(0.26, 10), '███░░░░░░░');
});

test('buildStats', () => {
  const s = buildStats({ board, projects, me: 'bbbb2222', now });
  assert.deepEqual(s.totals, { tasks: 5, workers: 3, costUsd: 1.11 });
  assert.deepEqual(s.week, { tasks: 7 }, 'the 2026-12-04T17 bucket is older than 7 days');
  const none = pace({ history: [], now });
  assert.deepEqual(s.projects, [
    { id: 'core', name: 'Swarm core', done: 2, total: 4, fraction: 0.5, milestone: null, pace: none },
    { id: 'gtm', name: 'R&D <"GTM">', done: 0, total: 0, fraction: 0, milestone: null, pace: none },
  ]);
  assert.deepEqual(s.pace, none);
  const history = [{ ref: 'core/a', size: 'S', mergedAt: '2026-12-11T17:30:00Z', who: 'serg1210' }, { ref: 'gtm/b', size: 'M', mergedAt: '2026-12-10T12:00:00Z' }];
  const live = buildStats({ board, projects: [{ ...projects[0], history: history.slice(0, 1) }, { ...projects[1], history: history.slice(1) }], now });
  assert.equal(live.projects[0].pace.text, '1 merged in the last hour');
  assert.equal(live.projects[1].pace.text, 'last merge 30 h ago, 1 since launch');
  assert.deepEqual(live.pace, pace({ history, now }));
  assert.equal(live.pace.text, '1 merged in the last hour, 2 since launch');
  assert.deepEqual(s.me, { id: 'bbbb2222', handle: 'MariaPisnetz', rank: 2, tasks: 1, costUsd: 0.74, linesChanged: 80 });
  assert.deepEqual(buildStats({ board, projects, me: 'zzzz9999', now }).me, { id: 'zzzz9999', handle: null, rank: null, tasks: 0, costUsd: 0, linesChanged: 0 });
  assert.equal(buildStats({ board, projects, now }).me, null);
});

test('renderStats', () => {
  const text = renderStats(buildStats({ board, projects, me: 'aaaa1111', now }));
  assert.match(text, /Swarm: 5 tasks merged by 3 workers, \$1\.11 donated/);
  assert.match(text, /This week: 7 tasks merged\nPace: No merges yet\n/);
  assert.match(text, new RegExp(`Swarm core.*${'█'.repeat(10)}${'░'.repeat(10)}.*2/4\n {13}Pace: No merges yet`), 'indented like the forecast lines');
  assert.match(text, /You: #1 of 2, 4 tasks, \$0\.37/, 'both serg1210 workers count as one person');
  assert.match(renderStats(buildStats({ board, projects, me: 'zzzz9999', now })), /You: not on the board yet\. One merged task puts you there\./);
  assert.doesNotMatch(renderStats(buildStats({ board, projects, now })), /You:/);
});

test('statsHtml', () => {
  const html = statsHtml(buildStats({ board, projects, me: 'aaaa1111', now }));
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<title>Swarm stats<\/title>/);
  assert.match(html, /<progress[^>]*value="2"[^>]*max="4"|<progress[^>]*max="4"[^>]*value="2"/);
  assert.match(html, /R&amp;D &lt;&quot;GTM&quot;&gt;/);
  assert.match(html, /<p class="m">Pace: No merges yet<\/p>/);
  assert.doesNotMatch(html, /R&D <"GTM">/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /(src|href)="https?:/i);
  assert.match(html, /prefers-color-scheme/);
});

test('swarm stats --json reads a checkout and creates no identity', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-stats-'));
  const p = path.join(dir, '.swarm', 'projects', 'game');
  fs.mkdirSync(path.join(p, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(p, 'project.json'), JSON.stringify({ name: 'Racing game', verify: [{ name: 't', run: 'true' }] }));
  fs.writeFileSync(path.join(p, 'tasks', 'grip.md'), '---\ntitle: Grip\n---\nDo it.\n');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-stats-home-'));
  const res = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'stats', '--json', '--cwd', dir], { encoding: 'utf8', env: { ...process.env, SWARM_HOME: home }, timeout: 20000 });
  assert.equal(res.status, 0, res.stderr);
  const s = JSON.parse(res.stdout);
  assert.deepEqual(s.projects, [{ id: 'game', name: 'Racing game', done: 0, total: 1, fraction: 0, milestone: null, pace: pace({ history: [] }) }]);
  assert.equal(s.pace.text, 'No merges yet');
  assert.equal(s.totals.tasks, 0);
  assert.equal(s.me, null);
  assert.deepEqual(fs.readdirSync(home), []);
});
