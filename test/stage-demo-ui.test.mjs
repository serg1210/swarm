import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';

const project = ms => ({
  id: 'game', name: 'Game', tasks: [{ ref: 'game/a', title: 'A', state: 'm' }, { ref: 'game/b', title: 'B', state: 'm' }], merged: 2, open: 0,
  milestones: [{ title: 'Level <1>', done: 2, total: 2, complete: true, ...ms }],
});
const versions = ms => projectLayers(project(ms), { active: 'Versions' });
const demo = 'https://example.org/demo?a=1&b=2';
const available = { state: 'available', verifiedAt: '2025-12-12T01:00:00Z', build: 'v<1>', url: 'https://example.org/live' };

test('stages precede the escaped title in Versions, with the demo marked unverified', () => {
  for (const [stage, label] of Object.entries({ playable: 'Playable', 'vertical-slice': 'Vertical slice', alpha: 'Alpha', beta: 'Beta', '1.0': '1.0' })) {
    const html = versions({ stage, demo });
    assert.ok(html.includes('<b>' + label + ' Level &lt;1&gt;</b>'));
    assert.match(html, /Unverified demo\. <a href="https:\/\/example.org\/demo\?a=1&amp;b=2" rel="noopener">Try it<\/a>/);
    assert.match(html, /<span class="meta">(Next version, )?2 of 2 tasks done<\/span>/);
    assert.doesNotMatch(html, /Shipped|is available| · /);
  }
});

test('untrusted stage and malformed or unsafe addresses never add a link or verified status', () => {
  for (const value of ['http://example.org', 'https://', 'javascript:alert(1)', 'https://name:pass@example.org',
    'https://example.org/" onclick="alert(1)', 'https:///example.org', 42]) {
    const html = versions({ stage: '<img>', demo: value, delivery: { ...available, url: value } });
    assert.doesNotMatch(html, /<img|Try it|is available|onclick|javascript:/);
  }
});

test('availability requires verified release evidence and withdrawals hide stale links', () => {
  const html = versions({ demo, delivery: available });
  assert.match(html, /Build v&lt;1&gt; is available\. <a/);
  assert.ok(html.includes('Verified <time datetime="' + available.verifiedAt + '">2025-12-12 01:00 UTC</time>'));
  assert.ok(html.includes('href="' + available.url + '" rel="noopener">Try it'));
  assert.doesNotMatch(html, /demo/);
  for (const patch of [{ state: 'withdrawn' }, { verifiedAt: null }, { build: '' }, { verifiedAt: '2999-01-01T00:00:00Z' }]) {
    assert.doesNotMatch(versions({ delivery: { ...available, ...patch } }), /Try it|is available/);
  }
  const withdrawn = versions({ demo, delivery: { ...available, state: 'withdrawn' } });
  assert.match(withdrawn, /<span class="sub">Public build withdrawn<\/span>/);
  assert.doesNotMatch(withdrawn, /Try it/);
  const pending = versions({ delivery: { state: 'pending', targetAt: '2027-01-01' } });
  assert.match(pending, /<span class="sub">Public release not confirmed<\/span>\s*<span class="sub">Release target Jan 1<\/span>/);
  assert.doesNotMatch(pending, /is available|Shipped/);
});

test('estimated quota and time only describe unfinished scope', () => {
  const effort = { tokens: 512000, hours: null };
  assert.match(versions({ complete: false, effort }), /About 512,000 tokens of work left<\/span>/);
  assert.match(versions({ complete: false, effort: { ...effort, hours: 0.7 } }), /About 512,000 tokens of work left, 1 hour at recent usage<\/span>/);
  assert.doesNotMatch(versions({ effort }), /tokens/);
});

test('release margin uses verified availability and its target, independently of receipt dates', () => {
  const promise = { promiseAt: '2025-12-10T01:00:00Z', shippedAt: '2025-12-08T01:00:00Z' };
  const html = versions({ delivery: { ...available, targetAt: '2025-12-11T01:00:00Z' }, promise });
  assert.match(html, /Merged Dec 8, 2 days early/);
  assert.match(html, /Target Dec 11, shipped Dec 12, 1 day late/);
});
