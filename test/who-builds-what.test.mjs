import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lowerFirst, ctaText, whoBuildsWhat } from '../site/story.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date('2026-12-11T18:00:00Z');

test('lowerFirst', () => {
  assert.equal(lowerFirst('Cars stay on the road'), 'cars stay on the road');
  assert.equal(lowerFirst('GTM copy that converts'), 'GTM copy that converts');
  assert.equal(lowerFirst('4K roads'), '4K roads');
  assert.equal(lowerFirst('README badges'), 'README badges');
  assert.equal(lowerFirst('iOS build'), 'iOS build');
  assert.equal(lowerFirst('X'), 'x');
  assert.equal(lowerFirst(''), '');
});

test('ctaText', () => {
  assert.equal(ctaText(null), 'Nothing open');
  assert.equal(ctaText({ title: 'Tune tyre friction', outcome: 'Cars grip at 200 km/h' }), 'Work on "Cars grip at 200 km/h" →');
  assert.equal(ctaText({ title: 'Write the glossary' }), 'Work on "Write the glossary" →');
  assert.equal(ctaText({ title: 'x', outcome: '' }), 'Work on "x" →');
  assert.equal(ctaText({ title: 'Let `swarm ledger` filter' }), 'Work on "Let swarm ledger filter" →');
  const long = ctaText({ title: 'Write the objections page: the hardest questions, answered straight' });
  assert.equal(long, 'Work on "Write the objections page: the hardest…" →');
  assert.equal(ctaText({ title: 't', outcome: 'Every run ends with a clear next step instead of a dead end' }), 'Work on "Every run ends with a clear next step…" →');
  assert.ok(!/accelerate/i.test(long));
});

test('whoBuildsWhat tells the story', () => {
  const tasks = [
    { ref: 'g/grip', title: 'Tune tyre friction', feature: 'Car physics' },
    { ref: 'g/brakes', title: 'Brake curves', feature: 'Car physics' },
    { ref: 'g/roads', title: 'Road textures', outcome: '4K roads everywhere' },
    { ref: 'g/menu', title: 'Main menu music' },
    { ref: 'g/sky', title: 'Sky shader' },
  ];
  const lines = whoBuildsWhat({
    tasks,
    claims: [{ ref: 'g/grip', who: 'serg1210' }, { ref: 'g/brakes', who: 'dani' }, { ref: 'g/brakes', who: 'serg1210' }, { ref: 'g/sky', who: 'ana' }, { ref: 'g/ghost', who: 'nobody' }],
    pulls: [{ ref: 'g/menu', who: 'ana', merged: null, closed: null }, { ref: 'g/sky', who: 'old', merged: '2026-12-10T00:00:00Z', closed: '2026-12-10T00:00:00Z' }, { ref: 'g/sky', who: 'gone', merged: null, closed: '2026-12-09T00:00:00Z' }],
    receipts: [{ task: 'g/roads', handle: 'vlad', ts: '2026-12-10T12:00:00Z' }, { task: 'g/menu', handle: 'stale', ts: '2026-12-01T12:00:00Z' }],
    now,
  });
  assert.deepEqual(lines.map((l) => [l.state, l.what, l.people]), [
    ['working', 'Car physics', ['serg1210', 'dani']],
    ['working', 'Sky shader', ['ana']],
    ['finishing', 'Main menu music', ['ana']],
    ['shipped', '4K roads everywhere', ['vlad']],
  ]);
  assert.deepEqual(lines.map((l) => l.text), [
    "serg1210's agent is working on car physics together with dani's agent",
    'ana\'s agent is working on "Sky shader"',
    'ana\'s agent is finishing "Main menu music"',
    'vlad\'s agent just shipped "4K roads everywhere"',
  ]);
});

test('three people, and the cap', () => {
  const tasks = Array.from({ length: 9 }, (_, i) => ({ ref: `g/t${i}`, title: `Task ${i}` }));
  const [first] = whoBuildsWhat({ tasks, claims: [{ ref: 'g/t0', who: 'a' }, { ref: 'g/t0', who: 'b' }, { ref: 'g/t0', who: 'c' }, { ref: 'g/t0', who: 'd' }], now });
  assert.equal(first.text, 'a\'s, b\'s, c\'s and d\'s agents are working on "Task 0"');
  const many = whoBuildsWhat({ tasks, claims: tasks.map((t) => ({ ref: t.ref, who: 'x' })), now });
  assert.equal(many.length, 6);
  assert.deepEqual(many.map((l) => l.what), ['Task 0', 'Task 1', 'Task 2', 'Task 3', 'Task 4', 'Task 5']);
  assert.deepEqual(whoBuildsWhat({ tasks, now }), []);
});

test('the page uses it', () => {
  const html = fs.readFileSync(path.join(root, 'site', 'index.html'), 'utf8');
  assert.match(html, /story\.mjs/);
  assert.match(html, /id="story"/);
  assert.match(html, /ctaText\(/);
  assert.match(html, /whoBuildsWhat\(/);
  assert.match(html, /\.vision\b/);
  assert.doesNotMatch(html, /Accelerate/);
});
