import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstCard, recommendation } from '../site/first.mjs';

const fix = (ref, size = 'S', state = 'o') => ({ ref, title: 'Fix ' + ref, size, state });
const board = tasks => [{ id: 'a', name: 'Library', tasks }];
const command = html => html.match(/<code id="c-first">([^<]+)<\/code>/)?.[1];
const preview = ref => 'npx github:serg1210/swarm first --repo serg1210/swarm --task ' + ref;

test('size wins over project order and a single draw splits the smallest pool', () => {
  const projects = [...board([fix('a/big', 'L'), fix('a/small'), fix('a/medium', 'M')]),
    { id: 'b', name: 'Tools', tasks: [fix('b/1'), fix('b/2'), fix('b/3')] }];
  const before = structuredClone(projects);
  for (const [draw, ref] of [[0, 'a/small'], [0.249, 'a/small'], [0.25, 'b/1'], [0.5, 'b/2'], [0.999, 'b/3']]) {
    const card = firstCard(projects, '?other=a/big', draw);
    assert.equal(command(card), preview(ref));
    assert.ok(card.includes('href="?task=' + ref + '"'));
    assert.equal(firstCard(projects, '', draw), card);
  }
  assert.deepEqual(projects, before);
  assert.equal(command(firstCard(board([fix('a/big', 'L'), fix('a/m', 'M')]))), preview('a/m'));
});

test('a shared task never switches to another on refresh or adopts URL options', () => {
  const query = '?task=a%2Fchosen&repo=somewhere&runner=cmd&start=go';
  const card = state => firstCard(board([fix('a/new'), fix('a/chosen', 'L', state)]), query);
  assert.equal(command(card('o')), preview('a/chosen'));
  assert.match(card('o'), /Large task/);
  assert.doesNotMatch(card('o'), /somewhere|--start|a\/new/);
  for (const state of ['r', 'w', 'm', 'blocked', 'draft', 'open']) {
    assert.equal(command(card(state)), undefined);
    assert.match(card(state), /no longer open/);
    assert.match(card(state), /href="\?"/);
  }
});

test('malformed links and untrusted snapshot refs cannot create commands', () => {
  for (const bad of ['', 'a/../b', '-a/b', 'a/-b', 'a/b#', 'a/b\n', 'a/b --runner', 'a/b;echo', 'a/b"', 'A/b', 'a/<b>', 'x/b']) {
    assert.equal(command(firstCard(board([fix('a/good'), fix(bad)]), '?task=' + encodeURIComponent(bad))), undefined);
    assert.equal(command(firstCard(board([fix(bad)]))), undefined);
  }
  assert.equal(command(firstCard(board([fix('a/good')]), '?task=a/good&%74ask=a/good')), undefined);
  assert.equal(command(firstCard([{ tasks: [fix('invalid ref')] }])), undefined);
  assert.match(firstCard([]), /href="#rows"/);
});

test('only trusted markup survives, including when the outcome is absent', () => {
  const unsafe = 'a <img onerror="x"> & b';
  const projects = board([{ ...fix('a/fix'), title: unsafe }]);
  for (const entry of [{}, { title: 'title', outcome: unsafe }]) {
    const html = firstCard([{ ...projects[0], name: '<script>', tasks: [{ ...projects[0].tasks[0], ...entry }] }]);
    assert.doesNotMatch(html, /<script>|<img|--start/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /&lt;img onerror=&quot;x&quot;&gt; &amp; b/);
  }
});

test('the preview precedes impact and setup, and the install panel has no second preview', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const first = html.indexOf('id="first-task"');
  assert.ok(first > 0 && first < html.indexOf('id="impact"'));
  const install = html.match(/<section[^>]+id="start"[\s\S]*?<\/section>/)[0];
  assert.doesNotMatch(install, /swarm first|c-first/);
});

test('Contribute picks from the next version while it has an open task', () => {
  const task = (ref, size = 'S', state = 'o') => ({ ref, size, state, title: ref });
  const p = { id: 'core', repo: 'serg1210/swarm', availabilityKnown: true, tasks: [task('core/later'), task('core/now', 'M'), task('core/soon', 'M'), task('core/taken', 'S', 'w')],
    current: { tasks: [{ ref: 'core/now' }, { ref: 'core/soon' }, { ref: 'core/taken' }] } };
  const picks = project => [0, 0.5, 0.99].map(draw => recommendation([project], draw).preview);
  assert.deepEqual(picks(p), ['core/now', 'core/soon', 'core/soon']);
  // With none open there, any open task will do.
  assert.deepEqual(picks({ ...p, current: { tasks: [{ ref: 'core/taken' }] } }), ['core/later', 'core/later', 'core/later']);
  assert.deepEqual(picks({ ...p, current: null }), ['core/later', 'core/later', 'core/later']);
});
