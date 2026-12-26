import test from 'node:test';
import assert from 'node:assert/strict';
import { pieceTip, selectedTask } from '../site/cards.mjs';
import { projectCard, projectLayers } from '../site/project-list.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const t = (n, state, over = {}) => ({ ref: `core/t${n}`, title: `Task ${n}`, outcome: `Outcome ${n}`, size: 'M', state, ...over });

const tasks = [
  t(1, 'm', { pr: { url: 'https://github.com/o/r/pull/7', n: 7, who: 'alice' } }),
  t(2, 'r', { pr: { url: 'https://github.com/o/r/pull/8', n: 8, who: 'bob' } }),
  t(3, 'w', { claim: { who: 'carol', t: new Date().toISOString() } }),
  t(4, 'o', { size: 'S' }),
  t(5, 'o', { size: 'L', title: 'Fix <b>this</b> & that' }),
];

// The row and the open project show the same strip, one square per task.
const board = { id: 'core', name: 'Swarm core', vision: 'V', tasks, merged: 1, review: 1, working: 1, open: 2, current: { id: '0.7', tasks: [tasks[3]] } };
const strips = () => [projectCard(board), projectLayers(board, { active: 'Overview' })];
const squares = (html) => html.match(/<button\b[^>]*\bdata-ref=[^>]*>/g) || [];

test('every square in a strip is one task, labelled', () => {
  for (const html of strips()) {
    const own = squares(html);
    assert.equal(own.length, tasks.length);
    for (const task of tasks) {
      const sq = own.find((s) => s.includes(`data-ref="${task.ref}"`));
      assert.ok(sq, `square for ${task.ref}`);
      assert.match(sq, /aria-label="[^"]+"/);
    }
    assert.match(own.find((s) => s.includes('core/t3')), /aria-label="[^"]*Task 3[^"]*Working/);
  }
});

test('tip shows title, outcome, size and state', () => {
  const s = text(pieceTip(tasks[3]));
  assert.match(s, /Task 4/);
  assert.match(s, /Outcome 4/);
  assert.match(s, /\bsmall\b/);
  assert.match(s, /\bOpen\b/);
  assert.match(text(pieceTip(tasks[4])), /\blarge\b/);
  assert.match(text(pieceTip(tasks[0])), /\bmedium\b/);
});

test('tip names who is on it', () => {
  const merged = pieceTip(tasks[0]);
  assert.match(merged, /href="https:\/\/github\.com\/o\/r\/pull\/7"/);
  assert.match(text(merged), /#7/);
  assert.match(text(merged), /alice/);
  assert.match(text(merged), /Merged/);
  assert.match(text(pieceTip(tasks[1])), /Open PR/);
  assert.match(text(pieceTip(tasks[2])), /carol/);
});

test('only open tasks can be picked', () => {
  const open = pieceTip(tasks[3]);
  assert.match(open, /data-task="core\/t4"/);
  assert.match(text(open), /Work on this/);
  for (const i of [0, 1, 2]) {
    assert.doesNotMatch(pieceTip(tasks[i]), /data-task=/);
    assert.doesNotMatch(text(pieceTip(tasks[i])), /Work on this/);
  }
});

test('tip escapes task text', () => {
  const html = pieceTip(tasks[4]);
  assert.doesNotMatch(html, /<b>this<\/b>/);
  assert.match(html, /&lt;b&gt;this&lt;\/b&gt; &amp; that/);
});

test('no interactive element inside a button of the row or its drawer', () => {
  const live = [{ ref: 'core/t3', who: 'carol', status: 'Running check', at: '2026-12-12T19:00:00Z' }];
  const html = projectCard(board, live, false, 'radar', { expanded: true });
  // The drawer links the pull request beside its button, never inside it.
  assert.match(html, /<\/button><a href="https:\/\/github\.com\/serg1210\/swarm\/pull\/8">/);
  for (const [, inner] of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
    assert.doesNotMatch(inner, /<a\b|<button\b|tabindex=/);
  }
});

test('strips keep their label and every task is reachable in visual order', () => {
  for (const html of strips()) {
    assert.match(html, /role="group" aria-label="Tasks in Swarm core\. Use arrow keys to move\."/);
    const own = squares(html);
    assert.deepEqual(own.map((s) => /data-ref="([^"]+)"/.exec(s)[1]), tasks.map((t) => t.ref));
    // One tab stop per strip. The arrow keys reach the other squares.
    assert.deepEqual(own.map((s) => /tabindex="(-?\d)"/.exec(s)[1]), ['0', '-1', '-1', '-1', '-1']);
    for (const sq of own) assert.match(sq, /aria-controls="task-tip"/);
  }
});

test('picking a different task changes the request and the link without changing the default', () => {
  const picked = tasks[4].ref;
  assert.equal(selectedTask(board), tasks[3]);
  assert.equal(selectedTask(board, picked), tasks[4]);
  const html = projectLayers(board, { active: 'Contribute', picked });
  assert.match(html, /Do only Swarm task core\/t5 for serg1210\/swarm#core\. If it is unavailable, stop\./);
  assert.match(html, /id="desktop-link">[^<]*\?task=core\/t5</);
  assert.match(html, /<p class="small">Outcome 5<\/p>/);
  assert.match(html, /id="reset-pick"/);
  assert.equal(selectedTask(board), tasks[3]);
  const usual = projectLayers(board, { active: 'Contribute' });
  assert.match(usual, /id="desktop-link">[^<]*\?task=core\/t4</);
  assert.doesNotMatch(usual, /Do only Swarm task|reset-pick/);
});

test('an unavailable or invalid selection never starts another open task', () => {
  for (const picked of ['core/t1', 'core/t2', 'core/t3', 'core/missing', 'gtm/t4', 'core/t4 && extra']) {
    assert.equal(selectedTask(board, picked), null);
    const html = projectLayers(board, { active: 'Contribute', picked });
    assert.match(html, /no longer open/);
    assert.doesNotMatch(html, /id="work"|id="cmd"|id="desktop-link"/);
  }
});

test('the preview escapes names, outcomes and attributes, and links only to HTTPS', () => {
  const bad = '"><img src=x>';
  const pr = { url: 'javascript:alert(1)', n: bad, who: bad };
  const html = pieceTip(t(1, 'r', { outcome: bad, pr }));
  assert.doesNotMatch(html, /<img|href=|javascript:/);
  assert.match(html, /&quot;&gt;&lt;img/);
  assert.doesNotMatch(pieceTip(t(2, 'o', { ref: bad })), /<img/);
  assert.doesNotMatch(pieceTip(t(3, 'w', { claim: { who: bad } })), /<img/);
  assert.match(pieceTip(t(4, 'm', { receipt: { handle: 'worker' } })), /worker/);
});
