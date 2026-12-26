import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pace, ago } from '../../../../site/pace.mjs';
import { pace as cliPace } from '../../../../src/pace.mjs';
import { projectCard, projectLayers, paceStrip, sortProjects } from '../../../../site/project-list.mjs';
import { buildStats, renderStats } from '../../../../src/stats.mjs';

const root = new URL('../../../../', import.meta.url).pathname;
const NOW = Date.parse('2026-12-12T18:00:00Z');
const H = 3_600_000;
const at = (hoursAgo) => new Date(NOW - hoursAgo * H).toISOString();
const done = (ref, size, hoursAgo, extra = {}) => ({ ref: `acme/x/${ref}`, size, mergedAt: at(hoursAgo), ...extra });
const many = (ages) => ages.map((h, i) => done(`t${i}`, 'M', h));

const history = [
  done('a', 'S', 1 / 6, { claimedAt: at(1 / 6 + 1), who: 'alice' }),
  done('a', 'S', 0.05, { who: 'alice' }), // the same task again: counted once, at its first time
  done('b', 'M', 2 / 3, { claimedAt: at(2 / 3 + 4), who: 'bob' }),
  done('c', 'L', 5, { claimedAt: at(7), who: 'alice' }),
  done('d', 'M', 20),
  done('e', 'M', 74),
  done('f', 'S', 146),
  done('g', 'M', 243),
  done('future', 'M', -2),
  { ref: 'acme/x/bad', size: 'M', mergedAt: 'not a date' },
];

test('counts that grow from the first merge', () => {
  const p = pace({ history, now: NOW });
  assert.equal(p.hour, 2);
  assert.equal(p.day, 4);
  assert.equal(p.total, 7);
  assert.equal(p.since, at(243));
  assert.equal(p.lastMinutes, 10);
  assert.equal(p.lastText, '10 min ago');
  const hours = Array(24).fill(0);
  hours[23] = 2; hours[18] = 1; hours[3] = 1;
  assert.deepEqual(p.hours, hours);
  assert.equal(p.streakHours, 1);
  assert.equal(p.bestHour, 2);
  assert.equal(p.leadHours, 2);
  assert.equal(p.agentsToday, 2);
  assert.equal(p.text, '2 merged in the last hour, 4 in 24 hours, 7 since launch');
  assert.deepEqual(cliPace({ history, now: new Date(NOW) }), p, 'the CLI runs the same code');
});

test('launch day looks like what it is: work landing now', () => {
  const launch = pace({ history: many([0.1, 0.3, 0.5]), now: NOW });
  assert.equal(launch.text, '3 merged in the last hour');
  assert.equal(launch.bestHour, 3);
  const none = pace({ history: [], now: NOW });
  assert.equal(none.text, 'No merges yet');
  assert.deepEqual(none.hours, Array(24).fill(0));
  assert.equal(none.total, 0);
  assert.equal(none.lastMinutes, null);
  assert.equal(none.lastText, null);
  assert.equal(none.streakHours, 0);
  assert.equal(none.bestHour, 0);
  assert.equal(none.leadHours, null);
  for (const key of ['perDay', 'momentum', 'trend', 'week']) assert.ok(!(key in none), `no ${key}`);
});

test('a quiet hour shows when the last merge landed', () => {
  assert.equal(pace({ history: many([125 / 60]), now: NOW }).text, 'last merge 2 h ago, 1 in 24 hours');
  assert.equal(pace({ history: many([30]), now: NOW }).text, 'last merge 30 h ago, 1 since launch');
  assert.equal(ago(0), 'just now');
  assert.equal(ago(59), '59 min ago');
  assert.equal(ago(47 * 60 + 59), '47 h ago');
  assert.equal(ago(72 * 60), '3 days ago');
  assert.equal(ago(null), null);
});

test('a streak counts hours in a row with a merge, allowing the current hour to be empty', () => {
  assert.equal(pace({ history: many([0.5, 1.5, 2.5, 3.5, 5.5]), now: NOW }).streakHours, 4);
  assert.equal(pace({ history: many([1.5, 2.5, 3.5]), now: NOW }).streakHours, 3);
  assert.equal(pace({ history: many([2.5]), now: NOW }).streakHours, 0);
});

const project = (p) => ({ id: 'acme', name: 'X', vision: 'Make x', tasks: [], milestones: [], current: null, forecast: null,
  merged: 0, open: 0, review: 0, working: 1, ...p });
const card = (p) => projectCard(project(p), []);

test('a project row shows the counts, and spend under its own name', () => {
  const html = card({ pace: pace({ history, now: NOW }), spend: { day: 1.5, week: 4 } });
  assert.match(html, /<b>2<\/b> merged in the last hour/);
  assert.match(html, /\$4\.00/);
  assert.doesNotMatch(html, /on pace|current pace|speeding|slowing|steady|7 days/i);
  assert.doesNotMatch(card({ pace: pace({ history: [], now: NOW }), spend: { day: 0, week: 0 } }), /since launch|last merge/);
  // The row leads with the last hour. The longer counts and the streak are on the Overview tab.
  const streak = projectLayers(project({ pace: pace({ history: many([0.5, 1.5, 2.5, 3.5]), now: NOW }), spend: { day: 0, week: 0 } }), { active: 'Overview' });
  assert.match(streak, /4 hours in a row/);
  const quiet = card({ pace: pace({ history: many([125 / 60]), now: NOW }), spend: { day: 0, week: 0 } });
  assert.doesNotMatch(quiet, /in the last hour/);
  assert.doesNotMatch(quiet, /hours in a row/);
  assert.match(quiet, /last merge/);
  assert.match(quiet, /2 h ago/);
});

test('the Overview tab explains the pace and keeps spend apart', () => {
  const html = projectLayers(project({ pace: pace({ history, now: NOW }), spend: { day: 1.5, week: 4 } }), { active: 'Overview' });
  assert.ok(html.includes('Pace: 2 merged in the last hour, 4 in 24 hours, 7 since launch'), html);
  assert.match(html, /Quota used: \$1\.50 today, \$4\.00 this week/);
  assert.match(html, /Best hour: 2 merged/);
  assert.match(html, /2 agents merged work in 24 hours/);
  assert.match(html, /Claim to merge: about 2 hours/);
  assert.equal((html.match(/role="img"[^>]*aria-label="[^"]*last 24 hours/g) || []).length, 1);
  assert.doesNotMatch(html, /on pace|current pace/i);
  const cheap = project({ id: 'a', spend: { day: 0, week: 1 } }), dear = project({ id: 'b', spend: { day: 0, week: 9 } });
  assert.deepEqual(sortProjects([cheap, dear], 'quota').map((p) => p.id), ['b', 'a']);
});

test('a 24-hour strip, one bar per hour', () => {
  const html = paceStrip([...Array(23).fill(0), 2]);
  assert.equal(html.match(/<i\b/g).length, 24);
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="[^"]*last 24 hours[^"]*"/);
  assert.equal(paceStrip(Array(24).fill(0)).match(/<i\b/g).length, 24);
});

test('swarm stats reports the same pace, per project and overall', () => {
  const other = [{ ...done('y', 'S', 3), ref: 'acme/w/y' }];
  const stats = buildStats({
    board: { totals: {}, byProject: {} },
    projects: [{ id: 'acme/x', name: 'X', tasks: [], history }, { id: 'acme/w', name: 'W', tasks: [], history: other }],
    now: new Date(NOW),
  });
  assert.deepEqual(stats.projects[0].pace, pace({ history, now: NOW }));
  assert.deepEqual(stats.pace, pace({ history: [...history, ...other], now: NOW }));
  const text = renderStats(stats);
  assert.ok(text.includes(`Pace: ${stats.pace.text}`), text);
  assert.ok(text.includes('Pace: 2 merged in the last hour, 4 in 24 hours, 7 since launch'), text);
});

test('the page uses the shared pace and never calls spend pace', () => {
  const page = fs.readFileSync(`${root}site/index.html`, 'utf8');
  assert.match(page, /from '\.\/pace\.mjs'/);
  assert.doesNotMatch(page, /on pace for|at current pace|projects the current pace/i);
  assert.ok(fs.existsSync(`${root}docs/PACE.md`), 'docs/PACE.md explains the measure');
});
