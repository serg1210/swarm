import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, renderStats, statsHtml } from '../../../../src/stats.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const board = { totals: { tasks: 2, workers: 1, costUsd: 0 }, workers: [], byProject: {} };
const milestone = { id: 'two', title: 'v2 Streets', benefit: 'Walk down a lit street', percent: 50, eta: 'likely in about 8 hours' };
const stats = (effort, current = milestone) => buildStats({
  board, now, projects: [{ id: 'city', name: 'Open City', tasks: [{ state: 'done' }, { state: 'open' }], milestone: current && { ...current, ...(effort !== undefined && { effort }) } }],
});

test('text and HTML say how many tokens the milestone still needs', () => {
  const s = stats({ tokens: 1_253_614, hours: 30 });
  const lines = renderStats(s).split('\n').map((l) => l.trim());
  const at = lines.indexOf('About 1,250,000 tokens left to 100%');
  assert.ok(at >= 0, 'the text output must show the tokens left');
  assert.ok(at > lines.indexOf('likely in about 8 hours. At 100%: Walk down a lit street'));
  assert.ok(statsHtml(s).includes('About 1,250,000 tokens left to 100%'));
});

test('small and exact figures are not distorted', () => {
  for (const [tokens, shown] of [[113_000, '113,000'], [999, '999'], [12_345, '12,300'], [999_999, '1,000,000'], [10_000_000, '10,000,000']]) {
    assert.ok(renderStats(stats({ tokens, hours: null })).includes(`About ${shown} tokens left to 100%`), String(tokens));
  }
});

test('no figure, no line', () => {
  for (const s of [stats(), stats(null), stats({ hours: 3 }), stats({ tokens: 0, hours: 0 }), stats({ tokens: NaN }), stats({ tokens: Infinity }), stats({ tokens: -5 }), stats(undefined, null)]) {
    for (const out of [renderStats(s), statsHtml(s)]) assert.doesNotMatch(out, /tokens left|NaN|undefined|Infinity/);
  }
  assert.match(renderStats(stats()), /likely in about 8 hours\. At 100%: Walk down a lit street/);
});
