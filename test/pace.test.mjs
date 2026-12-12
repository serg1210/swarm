import test from 'node:test';
import assert from 'node:assert/strict';
import { pace, ago } from '../site/pace.mjs';
import { forecast } from '../site/forecast.mjs';
import { liveProject, projectCard, projectLayers, paceStrip } from '../site/cards.mjs';

const now = Date.parse('2026-12-12T18:00:00Z');
const at = (h) => new Date(now - h * 3_600_000).toISOString();

test('ago keeps whole units at each boundary', () => {
  assert.equal(ago(0.9), 'just now');
  assert.equal(ago(1), '1 min ago');
  assert.equal(ago(60), '1 h ago');
  assert.equal(ago(48 * 60), '2 days ago');
});

test('the page history carries the author and gives the card a live last merge', () => {
  const p = { id: 'core', tasks: [{ ref: 'core/a', size: 'S', state: 'open' }, { ref: 'core/b', size: 'M', state: 'open' }], history: [{ ref: 'core/b', size: 'M', mergedAt: at(30) }] };
  const board = liveProject(p, { forecast, now, pulls: [{ ref: 'core/a', merged: at(3), who: 'alice' }] });
  assert.deepEqual(board.merges.map((m) => m.who ?? null).sort(), ['alice', null]);
  const pc = pace({ history: board.merges, now });
  assert.equal(pc.agentsToday, 1);
  assert.equal(pc.text, 'last merge 3 h ago, 1 in 24 hours, 2 since launch');
  const html = projectCard({ ...p, ...board, pace: pc, spend: { day: 0.25 }, lastMergeAt: at(3) });
  assert.match(html, /last merge <b><time data-merged="[^"]+"[^>]*>3 h ago<\/time><\/b>/);
  assert.match(html, /<b>\$0\.25<\/b> quota used today/);
});

test('the Pace layer shows the strip and the details that are known', () => {
  const history = [0.2, 0.4, 1.5].map((h, i) => ({ ref: `core/t${i}`, mergedAt: at(h), claimedAt: at(h + 2), who: i ? 'bob' : 'alice' }));
  const p = { id: 'core', name: 'Core', tasks: [], pace: pace({ history, now }) };
  const html = projectLayers(p, { open: 'pace' });
  assert.match(html, /<details data-layer="pace" class="layer" open><summary>Pace: 2 merged in the last hour, 3 in 24 hours<\/summary>/);
  assert.match(html, /Best hour: 2 merged/);
  assert.match(html, /2 agents merged work in 24 hours/);
  assert.match(html, /Claim to merge: about 2 hours/);
  const quiet = projectLayers({ ...p, pace: pace({ history: [], now }) }, { open: 'pace' });
  assert.match(quiet, /Pace: No merges yet/);
  assert.doesNotMatch(quiet, /agents merged work|Claim to merge/);
  assert.match(paceStrip([...Array(23).fill(0), 4]), /aria-label="[^"]*last 24 hours[^"]*0, 4"/);
});
