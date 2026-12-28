import test from 'node:test';
import assert from 'node:assert/strict';
import { swarmMap, pieces, pieceTip, projectCard, projectLayers, selectedTask, nextTask } from '../site/cards.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const t = (n, state, over = {}) => ({ ref: `core/t${n}`, title: `Task ${n}`, outcome: `Outcome ${n}`, size: 'M', state, ...over });

const tasks = [
  t(1, 'm', { pr: { url: 'https://github.com/o/r/pull/7', n: 7, who: 'alice' } }),
  t(2, 'r', { pr: { url: 'https://github.com/o/r/pull/8', n: 8, who: 'bob' } }),
  t(3, 'w', { claim: { who: 'carol', t: new Date().toISOString() } }),
  t(4, 'o', { size: 'S' }),
  t(5, 'o', { size: 'L', title: 'Fix <b>this</b> & that' }),
];

test('every square in the map is one task, labelled', () => {
  for (const html of [swarmMap(tasks, new Set(['core/t4'])), pieces(tasks)]) {
    const squares = html.match(/<i\b[^>]*>/g) || [];
    const own = squares.filter((s) => /data-ref=/.test(s));
    assert.equal(own.length, tasks.length);
    for (const task of tasks) {
      const sq = own.find((s) => s.includes(`data-ref="${task.ref}"`));
      assert.ok(sq, `square for ${task.ref}`);
      assert.match(sq, /aria-label="[^"]+"/);
    }
    assert.match(own.find((s) => s.includes('core/t3')), /aria-label="[^"]*Task 3[^"]*Working/);
  }
});

test('tip shows state, title and outcome, with the task size', () => {
  const s = text(pieceTip(tasks[3]));
  assert.match(s, /^Open(, \w+)? Task 4 Outcome 4\b/);
  assert.match(text(pieceTip({ ...tasks[3], size: 'M' })), /^Open, medium\b/);
  assert.match(text(pieceTip({ ...tasks[0], pr: null, deliveredBy: 'maintainer' })), /^Done by a maintainer\b/);
  assert.match(text(pieceTip({ ...tasks[1], pr: { n: 9, draft: true } })), /^In review, draft\b/);
  assert.match(text(pieceTip({ ...tasks[2], state: 'q' })), /^In progress, no recent update\b/);
});

test('tip names who is on it', () => {
  const merged = pieceTip(tasks[0]);
  assert.match(merged, /href="https:\/\/github\.com\/o\/r\/pull\/7"/);
  assert.match(text(merged), /#7/);
  assert.match(text(merged), /alice/);
  assert.match(text(merged), /^Done\b/);
  assert.match(text(pieceTip(tasks[1])), /^In review\b/);
  assert.match(text(pieceTip(tasks[2])), /^In progress\b/);
  assert.match(text(pieceTip(tasks[2])), /carol/);
});

test('only open tasks can be picked', () => {
  const open = pieceTip(tasks[3]);
  assert.match(open, /data-task="core\/t4"/);
  assert.match(text(open), /Choose this task/);
  for (const i of [0, 1, 2]) {
    assert.doesNotMatch(pieceTip(tasks[i]), /data-task=/);
    assert.doesNotMatch(text(pieceTip(tasks[i])), /Choose this task/);
  }
});

test('tip escapes task text', () => {
  const html = pieceTip(tasks[4]);
  assert.doesNotMatch(html, /<b>this<\/b>/);
  assert.match(html, /&lt;b&gt;this&lt;\/b&gt; &amp; that/);
});

test('no interactive element inside the card button', () => {
  const version = { id: '0.7', title: 'v0.7', benefit: 'B', percent: 50, done: 1, total: 2, review: 0, working: 1, complete: false, forecast: null, tasks: tasks.slice(0, 2) };
  const html = projectCard({ id: 'core', name: 'Swarm core', vision: 'V', tasks, milestones: [version], current: version, pace: {}, stats: {} });
  for (const [, inner] of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
    assert.doesNotMatch(inner, /<a\b|<button\b|tabindex=/);
  }
});

test('maps keep their summary and every task is reachable in visual order', () => {
  for (const html of [swarmMap(tasks), pieces(tasks)]) {
    assert.match(html, /role="group" aria-label="1 merged, 1 in review, 1 being worked on, 2 open"/);
    const own = html.match(/<i\b[^>]*data-ref=[^>]*>/g);
    assert.deepEqual(own.map((s) => /data-ref="([^"]+)"/.exec(s)[1]), tasks.map((t) => t.ref));
    for (const sq of own) {
      assert.match(sq, /role="button"/);
      assert.match(sq, /tabindex="0"/);
      assert.match(sq, /aria-controls="task-tip"/);
    }
  }
});

test('picking a different task changes the action and the command without changing the default', () => {
  const p = { id: 'core', tasks, current: { tasks: [tasks[3]] } };
  const pickedRef = tasks[4].ref;
  assert.equal(nextTask(p), tasks[3]);
  assert.equal(selectedTask(p), tasks[3]);
  assert.equal(selectedTask(p, pickedRef), tasks[4]);
  const html = projectLayers(p, { open: 'join', pickedRef });
  assert.match(html, /data-layer="join"[^>]* open/);
  assert.match(html, /<code id="cmd">swarm run --task core\/t5 --repo serg1210\/swarm<\/code>/);
  assert.match(html, /<p class="next">.*Outcome 5/);
  assert.match(html, /id="reset-pick"/);
  assert.equal(nextTask(p), tasks[3]);
  assert.doesNotMatch(projectLayers(p), /--task|reset-pick/);
});

test('an unavailable or invalid selection never starts another open task', () => {
  const p = { id: 'core', tasks };
  for (const pickedRef of ['core/t1', 'core/t2', 'core/t3', 'core/missing', 'gtm/t4', 'core/t4 && extra']) {
    assert.equal(selectedTask(p, pickedRef), null);
    const html = projectLayers(p, { open: 'join', pickedRef });
    assert.match(html, /id="work" disabled/);
    assert.match(html, /no longer open/);
    assert.doesNotMatch(html, /id="cmd"|id="copy"/);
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
