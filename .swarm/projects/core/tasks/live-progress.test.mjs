import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { progressStatus, shouldPublish } from '../../../../src/progress.mjs';
import { liveFeed } from '../../../../site/live.mjs';
import { projectCard } from '../../../../site/project-list.mjs';

test('statuses are the fixed one-line sentences', () => {
  assert.equal(progressStatus({ kind: 'writing', runner: 'claude', attempt: 2 }), 'Agent claude writing, attempt 2');
  assert.equal(progressStatus({ kind: 'checking', check: 'unit-tests' }), 'Running check: unit-tests');
  for (const kind of ['claimed', 'writing', 'checking', 'verified', 'failed', 'submitted', 'released', 'held']) {
    const s = progressStatus({ kind, runner: 'claude', attempt: 1, check: 'unit-tests', pr: 53 });
    assert.equal(typeof s, 'string');
    assert.ok(s.length > 0 && s.length <= 80 && !/\n/.test(s), `${kind}: "${s}"`);
  }
  assert.throws(() => progressStatus({ kind: 'thinking' }), RangeError);
  const long = progressStatus({ kind: 'checking', check: 'x'.repeat(200) });
  assert.ok(long.length <= 80);
});

test('progress is throttled but never misses a final step', () => {
  const a = { kind: 'writing', status: 'Agent claude writing, attempt 1' };
  assert.equal(shouldPublish(null, a, 0), true);
  assert.equal(shouldPublish({ ...a, at: 0 }, a, 60_000), false, 'nothing changed');
  const b = { kind: 'writing', status: 'Agent claude writing, attempt 2' };
  assert.equal(shouldPublish({ ...a, at: 0 }, b, 5_000), false, 'too soon');
  assert.equal(shouldPublish({ ...a, at: 0 }, b, 25_000), true);
  assert.equal(shouldPublish({ ...a, at: 0 }, { kind: 'checking', status: 'Running check: unit-tests' }, 1_000), true, 'new kind');
  for (const kind of ['verified', 'failed', 'submitted', 'released', 'held']) {
    assert.equal(shouldPublish({ kind, status: 's', at: 0 }, { kind, status: 's' }, 1), true, kind);
  }
});

const NOW = Date.parse('2026-12-12T04:00:00Z');
const ago = (min) => new Date(NOW - min * 60_000).toISOString();
const marker = (doc) => `<!-- swarm:progress ${Buffer.from(JSON.stringify(doc)).toString('base64')} -->`;
const comment = ({ task = 'core/a', key = 'aaaaaaaaaaaaaaaa', phase = 'writing', status = 'Agent claude writing, attempt 1', step = 5, total = 7, min = 1, who = 'serg1210', id = 1 } = {}) => ({
  id,
  body: `Working on ${task}\n\n${marker({ kind: 'progress', task, phase, status, step, total, ts: ago(min), signer: { id: key } })}`,
  user: { login: who }, updated_at: ago(min), created_at: ago(30), html_url: `https://github.com/serg1210/swarm/issues/1#issuecomment-${id}`,
});
const claims = [{ ref: 'core/a', key: 'aaaaaaaaaaaaaaaa' }, { ref: 'core/b', key: 'bbbbbbbbbbbbbbbb' }];

test('one live line per working agent, newest first', () => {
  const feed = liveFeed([
    comment({ id: 1, min: 3, status: 'Agent claude writing, attempt 1' }),
    comment({ id: 2, min: 1, status: 'Running check: unit-tests', step: 6 }),
    comment({ id: 3, task: 'core/b', key: 'bbbbbbbbbbbbbbbb', who: 'dani', min: 2, status: 'Agent codex writing, attempt 1' }),
  ], { now: NOW, claims });
  assert.equal(feed.length, 2);
  assert.equal(feed[0].ref, 'core/a');
  assert.equal(feed[0].status, 'Running check: unit-tests');
  assert.equal(feed[0].step, 6);
  assert.equal(feed[0].total, 7);
  assert.equal(feed[0].who, 'serg1210');
  assert.equal(feed[1].who, 'dani');
  assert.ok(new Date(feed[0].at) > new Date(feed[1].at));
});

test('updates without a matching live claim are ignored', () => {
  const feed = liveFeed([
    comment({ key: 'cccccccccccccccc' }),
    comment({ task: 'core/z' }),
    { body: 'no marker here', user: { login: 'x' }, updated_at: ago(1) },
    { body: '<!-- swarm:progress not-base64!! -->', user: { login: 'x' }, updated_at: ago(1) },
  ], { now: NOW, claims });
  assert.deepEqual(feed, []);
});

test('stale updates drop off', () => {
  assert.equal(liveFeed([comment({ min: 20 })], { now: NOW, claims }).length, 0);
  assert.equal(liveFeed([comment({ min: 14 })], { now: NOW, claims }).length, 1);
});

test('status is one short line', () => {
  const [e] = liveFeed([comment({ status: 'line one\nline two ' + 'y'.repeat(200) })], { now: NOW, claims });
  assert.ok(e && !/\n/.test(e.status) && e.status.length <= 80);
});

const page = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');

test('the page streams the feed', () => {
  assert.match(page, /from '\.\/live\.mjs'/);
  assert.match(page, /liveFeed\(/);
  assert.match(page, /If-None-Match/);
  assert.match(page, /sort=updated/);
});

test('the board reads and writes progress markers', () => {
  const board = readFileSync(new URL('../../../../src/board/github.mjs', import.meta.url), 'utf8');
  assert.match(board, /progress/);
  assert.match(board, /PATCH/);
});

const card = {
  id: 'core', name: 'Swarm core', vision: 'Leftover quota becomes verified work', working: 1, merged: 15, review: 1, open: 0,
  tasks: [
    { ref: 'core/codex-quota', title: 'Read Codex rate-limit windows', outcome: 'Codex volunteers keep a reserve', state: 'r' },
    { ref: 'core/live-progress', title: 'Stream what each working agent is doing', outcome: 'Visitors watch agents work', state: 'w' },
  ],
  milestones: [{ id: '0.6', title: 'v0.6 Codex quota', benefit: 'Codex reserve', percent: 0, done: 0, total: 1, review: 1, working: 0, complete: false, forecast: null, tasks: [{ ref: 'core/codex-quota', state: 'r' }] }],
  pace: { weekPace: 1 },
};
card.current = card.milestones[0];

// The page renders each project as a row of site/project-list.mjs. Its lines name the task by title.
test('a closed row shows agents working outside its current version', () => {
  const live = [{ ref: 'core/live-progress', who: 'serg1210', key: 'aaaaaaaaaaaaaaaa', phase: 'checking', status: 'Running check: unit-tests', step: 6, total: 7, at: ago(1), url: 'https://github.com/x' }];
  const html = projectCard(card, live);
  const block = (html.match(/class="live-lines"[\s\S]*$/) || [])[0];
  assert.ok(block, 'the row has a live-lines block');
  assert.equal(block.match(/data-line=/g).length, 1);
  const t = block.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  assert.match(t, /serg1210/);
  assert.match(t, /Stream what each working agent is doing/);
  assert.match(t, /Running check: unit-tests/);
  assert.match(t, /6 of 7/);
});

test('no live entries, no live block; values are escaped', () => {
  assert.ok(!/\blive-lines\b/.test(projectCard(card)));
  assert.ok(!/\blive-lines\b/.test(projectCard(card, [])));
  const html = projectCard(card, [{ ref: 'core/live-progress', who: '<img src=x>', status: '<b>x</b>', step: 1, total: 7, at: ago(1) }]);
  assert.match(html, /class="live-lines"/);
  assert.ok(!html.includes('<img src=x>') && !html.includes('<b>x</b>'));
});
