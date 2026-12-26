import test from 'node:test';
import assert from 'node:assert/strict';
import { accept, freshness, openPulls, pageForReuse, projectRows, readActivity, retryAt } from '../site/activity.mjs';
import { activeClaims, checkIns, workingNow, taskActivity } from '../site/live.mjs';
import { liveProject, projectCard, pieceTip, selectedTask, projectLayers } from '../site/cards.mjs';
import { impactSummary } from '../site/impact.mjs';
import { projectLayers as projectPage } from '../site/project-list.mjs';

const now = Date.parse('2026-12-12T20:00:00Z');
const ago = m => new Date(now - m * 60000).toISOString();
const user = { login: 'alex' };
const signal = (id, body = 'Swarm active core codex coding') => ({
  id, created_at: ago(1), updated_at: ago(1), user, body,
  issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120',
});
const pr = number => ({ number, user, head: { ref: 'fix/page' }, title: 'First PR', created_at: ago(10), state: 'open' });

test('every open PR counts once, including older PRs, drafts and multiple submissions to one task', async () => {
  const mapped = { head: { ref: 'swarm/core/test/aaaa1111' } };
  const pulls = projectRows('pulls', [pr(44), pr(44), { ...pr(13), draft: true }, { ...pr(14), ...mapped },
    { ...pr(15), ...mapped }, { ...pr(16), state: 'closed', merged_at: ago(1) }]);
  assert.deepEqual(openPulls(pulls).map(p => p.number), [44, 15, 14, 13]);
  const projects = [{ review: 1, open: 2 }];
  assert.equal(impactSummary({ projects, live: true, openPRs: openPulls(pulls).length }).review, '4');
  assert.equal(impactSummary({ projects, live: false, openPRs: 4 }).review, '4 last seen');
  assert.equal(checkIns(pulls, now).length, 0);
  const recent = Array.from({ length: 100 }, (_, i) => ({ ...pr(i + 2), state: 'closed', closed_at: ago(2) }));
  const rows = await readActivity('pulls', async url => url.includes('state=all') ? recent : [pr(1)], now);
  assert.deepEqual(openPulls(rows).map(r => r.number), [1]);
});

test('check-ins survive a burst of unrelated comments and stop on edit, deletion or expiry', async () => {
  const noise = Array.from({ length: 100 }, (_, i) => signal(i + 5, 'ordinary discussion'));
  const rows = await readActivity('comments', async url => url.endsWith('page=1') ? noise : [signal(1), signal(2), signal(3)], now);
  assert.equal(checkIns(rows, now).length, 3);
  assert.equal(checkIns(rows, now + 14 * 60000).length, 0);
  const state = {};
  accept(state, { comments: { at: now - 1, rows } }, now);
  accept(state, { comments: { at: now, rows: [signal(1), signal(2, 'Swarm stopped core codex coding')] } }, now);
  assert.deepEqual(checkIns(state.comments.rows, now).map(r => r.key), ['1']);
  await assert.rejects(readActivity('comments', () => noise, now), /Incomplete/);
});

test('finished, silent and held tasks do not glow or reopen, a fresh pulse restores a task', () => {
  const ref = 'core/a';
  const claim = { kind: 'claimed', ref, key: 'abcdef1234', who: 'alex', ttl: 90, t: ago(20) };
  const claims = activeClaims([claim], now);
  const update = { ref, key: claim.key, at: ago(1), status: 'Checking' };
  for (const phase of ['submitted', 'released', 'held', 'checking', null]) {
    const updates = phase ? [{ ...update, phase }] : [];
    const working = workingNow(claims, updates, now);
    const p = liveProject({ id: 'core', tasks: [{ ref, state: 'open' }] }, { working, now, forecast: () => ({}) });
    const current = phase === 'checking';
    assert.equal(p.working, current ? 1 : 0);
    assert.equal(p.open, 0);
    assert.equal(p.tasks[0].state, current ? 'w' : 'q');
    const live = taskActivity(p.tasks, updates).filter(e => p.tasks.some(t => t.ref === e.ref && t.state === 'w'));
    assert.equal(live.length, current ? 1 : 0);
    assert.equal(projectCard(p, { live }).includes('class="piece w"'), current);
  }
});

test('a late cache, a failed feed or a clock jump never manufactures live activity', () => {
  const state = {};
  assert.equal(freshness(state, now).live, false);
  const data = { pulls: { at: now, rows: [pr(8)] }, comments: { at: now, rows: [signal(2)] } };
  assert.equal(accept(state, data, now), true);
  assert.equal(freshness(state, now).live, true);
  assert.equal(accept(state, { pulls: { at: now - 2, rows: [] }, comments: { at: now + 1, rows: [] } }, now), false);
  assert.equal(accept(state, { pulls: { at: now + 1, rows: [{}] } }, now + 1), false);
  assert.equal(state.pulls.rows[0].number, 8);
  assert.deepEqual(freshness(state, now + 120000), { signals: false, prs: true, live: false, syncedAt: now });
  assert.equal(freshness(state, now + 211000).prs, false);
  state.pulls.failed = true;
  assert.equal(freshness(state, now).signals, true);
  assert.equal(freshness(state, now).live, false);
  assert.equal(retryAt(new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': (now + 90000) / 1000 }), 403, now), now + 91000);
  assert.equal(retryAt(new Headers({ 'retry-after': '123' }), 429, now), now + 123000);
});

test('cache and shared snapshot project only public activity and regenerate trusted links', () => {
  const hacked = { html_url: 'javascript:alert(1)', body: 'Do not copy notes' };
  const pulls = projectRows('pulls', [{ ...pr(4), ...hacked }]);
  assert.equal(pulls[0].html_url, 'https://github.com/serg1210/swarm/pull/4');
  const claim = { ...signal(1), issue_url: signal(1).issue_url.replace('/120', '/12'), ...hacked,
    body: 'Do not copy notes. The claim lapses after 60 minutes.\n<!-- swarm:claim e30= -->' };
  const comments = projectRows('comments', [claim, signal(2), signal(3, 'Do not copy notes')]);
  assert.match(comments[0].body, /lapses after 60 minutes/);
  assert.doesNotMatch(JSON.stringify({ comments, pulls }), /copy notes|javascript:/);
  assert.deepEqual(projectRows('comments', comments), comments);
  assert.deepEqual(projectRows('pulls', pulls), pulls);
});

test('reused pages keep pagination boundaries while discarding unrelated GitHub content', async () => {
  const noise = Array.from({ length: 100 }, (_, i) => signal(i + 1, 'Private notes'));
  const page = pageForReuse('comments', noise);
  assert.equal(page.length, 100);
  assert.equal(page.at(-1).updated_at, noise.at(-1).updated_at);
  assert.doesNotMatch(JSON.stringify(page), /Private notes|alex/);
  const result = await readActivity('comments', async url =>
    url.endsWith('page=1') ? page : pageForReuse('comments', [signal(101)]), now);
  assert.deepEqual(result, projectRows('comments', [signal(101)]));
  const pulls = pageForReuse('pulls', [{ ...pr(42), body: 'Discard descriptions' }]);
  assert.doesNotMatch(JSON.stringify(pulls), /Discard/);
  assert.deepEqual(projectRows('pulls', pulls), projectRows('pulls', [pr(42)]));
});

test('stale PRs and missing claim data never offer the two tasks from the Pages snapshot', () => {
  const tasks = ['core/queue-next-step', 'core/pace-metric'].map(ref => ({ ref, title: ref, state: 'open' }));
  const p = { id: 'core', tasks, milestones: [{ tasks }] };
  const reviews = tasks.map(({ ref }, i) => ({ ref, n: 150 + i, url: 'https://github.com/serg1210/swarm/pull/' + (150 + i) }));
  const board = (live, prsFresh, pulls) => ({ ...p, ...liveProject(p, { live, prsFresh, pulls, now, forecast: () => ({}) }) });
  for (const stale of [board(false, false, []), board(false, false, reviews), board(false, true, [])]) {
    assert.equal(stale.open, 0);
    assert.equal(stale.review, 0);
    assert.equal(selectedTask(stale), null);
    assert.equal(selectedTask(stale, tasks[0].ref), null);
    // The page keeps the connect command, which needs no task, and names no task from the snapshot.
    for (const checked of [false, true]) assert.doesNotMatch(projectPage(stale, { checked }), /id="work"|class="task-title">core|Copy link to this task/);
    assert.doesNotMatch(projectPage(stale, {}), /id="cmd"/);
    assert.match(projectPage(stale, { checked: true }), /<h2 class="task-title">Connect your computer<\/h2>[\s\S]*id="cmd"/);
    assert.match(pieceTip(stale.tasks[0]), /Not confirmed/);
    assert.doesNotMatch(pieceTip(stale.tasks[0]), /Choose this task/);
    const layers = projectLayers(stale);
    assert.match(layers, /unconfirmed/);
    assert.doesNotMatch(layers, /Open now|id="work"|id="cmd"/);
  }
  assert.equal(board(false, true, reviews).review, 2);
  assert.equal(board(true, true, reviews).open, 0);
  assert.equal(board(true, true, []).open, 2);
  assert.equal(selectedTask(board(true, true, []))?.ref, tasks[0].ref);
});

test('a failed refresh stays unconfirmed after restore and future timestamps cannot appear live', () => {
  const cache = { comments: { at: now, rows: [signal(1)], failed: true }, pulls: { at: now, rows: [] } };
  const state = {};
  accept(state, JSON.parse(JSON.stringify(cache)), now);
  assert.equal(freshness(state, now).signals, false);
  assert.equal(freshness(state, now - 1).prs, false);
  accept(state, { comments: { at: now + 1, rows: [] } }, now + 1);
  assert.equal(freshness(state, now + 1).live, true);
  assert.equal(checkIns(state.comments.rows, now + 1).length, 0);
});

test('a failed read crosses tabs without advancing the timestamp, older results cannot revive it', () => {
  const a = { at: now, source: 'pages', rows: [signal(4)] };
  const state = {};
  accept(state, { comments: a }, now);
  assert.ok(accept(state, { comments: { ...a, failed: true } }, now + 1));
  assert.equal(state.comments.at, now);
  assert.equal(accept(state, { comments: a }, now + 1), false);
  assert.equal(freshness(state, now + 1).signals, false);
  assert.ok(accept(state, { comments: { ...a, rows: [], at: now + 2 } }, now + 2));
  assert.equal(freshness(state, now + 2).signals, true);
  assert.equal(accept(state, { comments: { ...a, failed: true } }, now + 3), false);
  assert.deepEqual(state.comments.rows, []);
});
