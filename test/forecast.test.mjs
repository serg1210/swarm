import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildBriefing } from '../src/briefing.mjs';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';
import { projectSummaries } from '../src/cli.mjs';
import * as site from '../site/forecast.mjs';
import * as src from '../src/forecast.mjs';
import { roadmap, forecastHours, throughputSamples } from '../src/milestones.mjs';

const now = new Date('2026-12-12T12:00:00Z');
const ago = (h) => new Date(now.getTime() - h * 3_600_000).toISOString();
const merged = (i, h, size = 'S', took = 1) => ({ ref: `core/h${i}`, size, claimedAt: ago(h + took), mergedAt: ago(h) });

// Two merges ten days ago, then six in the last two hours.
const burst = [merged(1, 240), merged(2, 236), ...[0.2, 0.5, 0.8, 1.1, 1.5, 1.9].map((h, i) => merged(10 + i, h))];
// One merge a day for two weeks, nothing in the last two days.
const steady = Array.from({ length: 12 }, (_, i) => merged(30 + i, 48 + i * 24, 'M', 6));
const open = (n, size = 'S') => Array.from({ length: n }, (_, i) => ({ ref: `core/o${i}`, size, state: 'open' }));

test('one implementation for the site and the CLI', () => {
  assert.equal(typeof site.forecast, 'function');
  assert.equal(src.forecast, site.forecast);
});

test('a burst of recent work shortens the forecast', () => {
  const f = site.forecast({ tasks: open(2), history: burst, now });
  const old = forecastHours(2, throughputSamples(burst.map((x) => x.mergedAt), { now, hours: 14 * 24 }));
  assert.ok(f.likely <= 6, `likely ${f.likely}h`);
  assert.ok(f.likely < old.likely, `new ${f.likely}h vs old ${old.likely}h`);
  assert.ok(f.conservative >= f.likely);
  assert.match(f.likelyText, /^(in about \d+ (hours|days|weeks)|within the hour|now)$/);
  assert.ok(Array.isArray(f.basis) || typeof f.basis === 'string');
  const basis = [].concat(f.basis);
  assert.ok(basis.length >= 1 && basis.length <= 3 && basis.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 120));
});

test('a steady pace gives days, not hours', () => {
  const f = site.forecast({ tasks: open(3, 'M'), history: steady, now });
  assert.ok(f.likely >= 24 && f.likely <= 24 * 7, `likely ${f.likely}h`);
});

test('in review is sooner than open; large is no sooner than small', () => {
  const rev = site.forecast({ tasks: [{ ref: 'core/x', size: 'M', state: 'review', since: ago(0.2) }], history: steady, now });
  const opn = site.forecast({ tasks: [{ ref: 'core/x', size: 'M', state: 'open' }], history: steady, now });
  assert.ok(rev.likely < opn.likely, `review ${rev.likely}h vs open ${opn.likely}h`);
  const big = site.forecast({ tasks: open(1, 'L'), history: steady, now });
  const small = site.forecast({ tasks: open(1, 'S'), history: steady, now });
  assert.ok(big.likely >= small.likely);
});

test('edges: nothing left, no history, same input same output', () => {
  const done = site.forecast({ tasks: [], history: burst, now });
  assert.equal(done.likely, 0);
  assert.equal(done.conservative, 0);
  const none = site.forecast({ tasks: open(2), history: [], now });
  assert.equal(none.likely, null);
  assert.deepEqual(site.forecast({ tasks: open(2), history: burst, now }), site.forecast({ tasks: open(2), history: burst, now }));
});

test('roadmap uses the new forecast', () => {
  const project = { tasks: [{ id: 'a', ref: 'core/a', size: 'S' }, { id: 'b', ref: 'core/b', size: 'S' }], milestones: [{ id: '1', title: 'v1', tasks: ['a', 'b'] }] };
  const r = roadmap(project, { state: () => 'open', history: burst, now });
  assert.ok(r.milestones[0].forecast.likely <= 6, `likely ${r.milestones[0].forecast.likely}h`);
  const legacy = roadmap(project, { state: () => 'open', mergedAt: burst.map((x) => x.mergedAt), now });
  assert.ok(legacy.milestones[0].forecast);
});

const task = (id) => ({ id, ref: `core/${id}`, size: 'S' });
const project = {
  id: 'core', tasks: ['a', 'b', 'c', 'd'].map(task),
  milestones: [{ id: 'first', tasks: ['a', 'b'] }, { id: 'second', tasks: ['c'] }, { id: 'third', tasks: ['d'] }],
};
const at = (id, age) => ({ ...task(id), mergedAt: ago(age) });

test('the worked example uses the same weights and quantiles as the design', () => {
  const f = site.forecast({
    now, tasks: [open(1, 'M')[0], { ...task('b'), state: 'review' }],
    history: [240, 240, 1, 1, 1, 1, 1, 1].map((h, i) => merged(i, h)),
  });
  assert.equal(f.likelyText, 'in about 3 hours');
  assert.equal(f.conservativeText, 'in about 7 hours');
  assert.equal(f.basis[0], '6 tasks merged in the last 2 hours.');
});

test('future, invalid, expired and repeated completions cannot inflate pace', () => {
  const history = [at('a', 1), at('a', 2), at('b', -1), { ...at('c', 3), mergedAt: 'bad' }];
  const run = (history) => site.forecast({ tasks: open(1), history, now });
  assert.deepEqual(run(history), run([at('a', 2)]));
  assert.equal(run([at('a', 336)]).likely, null);
  assert.equal(run([]).conservative, null);
  assert.deepEqual(run([...history].reverse()), run(history));
});

test('a stalled review loses half its discount after the median duration for its size', () => {
  const history = [merged(1, 1, 'M', 2), merged(2, 2, 'M', 6), merged(3, 3, 'S', 24)];
  const estimate = (state, h) => site.forecast({ tasks: [{ size: 'M', state, since: ago(h) }], now, history }).likely;
  assert.ok(estimate('review', 0) < estimate('working', 0));
  assert.ok(estimate('working', 0) < estimate('open', 0));
  assert.ok(Math.abs(estimate('review', 4) / estimate('open', 0) - 0.675) < 1e-10);
});

test('later versions wait for earlier work, but a shipped version stays shipped', () => {
  const plan = roadmap(project, { state: (t) => t.id === 'c' ? 'done' : 'open', history: burst, now });
  const [first, second, third] = plan.milestones;
  assert.equal(second.forecast.likely, 0);
  assert.ok(third.forecast.likely > first.forecast.likely);
  assert.equal(third.forecast.likely, site.forecast({ tasks: open(3), history: burst, now }).likely);
});

test('replay uses only information known at the prediction cutoff', () => {
  const run = (age) => src.backtest(project, { history: [at('a', 200), at('b', age), at('c', 1)], now });
  const fast = run(199), slow = run(2);
  assert.equal(fast.results[0].likely, slow.results[0].likely);
  assert.equal(fast.results[0].conservative, slow.results[0].conservative);
  assert.equal(fast.results[0].asOf, ago(200));
  assert.equal(fast.results[0].onTime, true);
  assert.equal(slow.results[0].onTime, false);
  assert.equal(slow.total, 2);
  assert.equal(slow.hits, 1);
  assert.equal(slow.coverage, 0.5);
  assert.equal(slow.incomplete, 1);
});

test('ties, out-of-order and unfinished versions do not become easy backtest wins', () => {
  const summary = src.backtest(project, { history: [at('a', 3), at('b', 3), at('c', 3), at('d', -1)], now });
  assert.equal(summary.total, 0);
  assert.equal(summary.coverage, null);
  assert.equal(summary.medianAbsoluteErrorHours, null);
  assert.equal(summary.skipped, 2);
  assert.equal(summary.incomplete, 1);
});

test('only signed ledger records for this project appear in public history', () => {
  const receipt = { kind: 'receipt', valid: true, project: 'core', task: 'a', ts: ago(3), usage: { costUsd: 1 } };
  const history = src.receiptHistory(project, [
    receipt, { ...receipt, ts: ago(1) }, { ...receipt, task: 'b', valid: false },
    { ...receipt, task: 'c', project: 'other' }, { ...receipt, task: 'd', kind: 'review' },
  ], now);
  assert.deepEqual(history, [{ ref: 'core/a', size: 'S', mergedAt: ago(3) }]);
});

const root = fileURLToPath(new URL('../', import.meta.url));
test('the backtest CLI reads the requested checkout and scopes JSON to one project', () => {
  const run = (...args) => execFileSync(process.execPath, ['bin/swarm.mjs', 'forecast', '--backtest', '--cwd', root, '--project', 'core', ...args], { cwd: root, encoding: 'utf8' });
  const output = JSON.parse(run('--json'));
  assert.deepEqual(output.reports.map((r) => r.project), ['core']);
  assert.match(output.note, /receipt/);
  assert.match(run(), /85% deadline met/);
});

test('board claims affect both the briefing and stats without leaking across projects', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-forecast-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = path.join(dir, '.swarm', 'projects', 'core');
  fs.mkdirSync(path.join(base, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(base, 'project.json'), JSON.stringify({ name: 'Game', verify: [],
    milestones: [{ id: 'v1', title: 'Next release', tasks: ['a', 'b'] }] }));
  for (const id of ['a', 'b']) fs.writeFileSync(path.join(base, 'tasks', id + '.md'), `---\ntitle: Task ${id}\nsize: M\n---\n`);
  const receipts = [{ project: 'core', task: 'prior', valid: true, kind: 'receipt', ts: ago(1) }];
  const summary = (live) => projectSummaries(dir, receipts, { claims: new Map([['core/a', live]]), now })[0];
  const idle = summary([]), busy = summary([{ exp: ago(-1) }]), pending = summary([{ submitted: true }]);
  assert.ok(idle.milestone.forecast.likely > busy.milestone.forecast.likely);
  assert.ok(busy.milestone.forecast.likely > pending.milestone.forecast.likely);
  const { milestone } = pending;
  const briefing = buildBriefing({
    registry: [{ repo: 'one/game', project: 'core', name: 'Game' }], chosen: ['one/game'],
    tasksByRepo: { 'one/game': [] }, milestones: { 'one/game#core': milestone, 'two/game#core': idle.milestone },
  });
  const stats = buildStats({ board: {}, projects: [pending], now });
  for (const text of [briefing.text.join(' '), renderStats(stats), statsHtml(stats)]) {
    assert.ok(text.includes(milestone.forecast.basis[0]));
    assert.ok(text.includes(milestone.forecast.likelyText));
    assert.ok(text.includes(milestone.forecast.conservativeText));
  }
  // The pace comes from the same history the forecast uses, in the shared wording.
  assert.equal(stats.projects[0].pace.text, 'last merge 1 h ago, 1 in 24 hours');
  assert.deepEqual(stats.pace, stats.projects[0].pace);
  for (const text of [renderStats(stats), statsHtml(stats)]) assert.ok(text.includes('Pace: last merge 1 h ago, 1 in 24 hours'));
});

test('online forecasts match Pages timestamps and tolerate an unavailable board', async () => {
  const pr = (id, created_at, merged_at) => ({ head: { ref: `swarm/core/${id}/abcd1234` }, created_at, merged_at });
  const board = { kind: 'github', repoPath: 'repos/o/r', api: async () => [
    pr('a', ago(1), null), pr('b', ago(5), ago(2)), pr('b', ago(8), ago(4)),
    { ...pr('c', ago(10), null), closed_at: ago(3) }, { head: { ref: 'unrelated' } },
  ] };
  const times = await src.pullTimes(board);
  assert.equal(times.get('core/a').openedAt, ago(1));
  assert.equal(times.get('core/b').mergedAt, ago(4));
  assert.equal(times.get('core/c')?.openedAt, undefined);
  assert.equal(times.has('unrelated'), false);
  assert.equal((await src.pullTimes({ ...board, api: async () => { throw new Error('offline'); } })).size, 0);
});
