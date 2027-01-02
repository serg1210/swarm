import test from 'node:test';
import assert from 'node:assert/strict';
import { progressReporter } from '../src/worker.mjs';
import { accept, freshness, pageForReuse } from '../site/activity.mjs';
import { liveFeed, workingNow } from '../site/live.mjs';

// Swarm core, 2027-01-02. Seconds from 03:20:44 UTC for writing, unit tests,
// task check, verification and submission. The order within a second matters.
// Each nested list starts with the transition, followed by heartbeat edits.
// Use relative times and synthetic identities. No real signatures or network.
const runs = [
  { issue: 564, times: [[10,71], [133,192,252], [299], [299], [304]] },
  { issue: 565, times: [[2,64,128,183,231,289,338,395], [426,485,546], [548], [548], [552]] },
  { issue: 566, times: [[3,65], [74,134,194], [238], [239], [244]] },
  { issue: 567, times: [[6,68,131], [239,303], [348], [349], [352]] },
];
const base = Date.UTC(2027, 0, 2);
const iso = ms => new Date(ms).toISOString();
const login = 'contributor', key = '1234567890abcdef';
const claimFor = issue => ({ id: issue * 2, ref: 'core/example-' + issue, who: login, key, t: iso(base), ttl: 90 });
const stages = [
  ['writing', { attempt: 1 }],
  ['checking', { check: 'unit-tests' }],
  ['checking', { check: 'task-1' }],
  ['verified', {}],
  ['submitted', { pr: 1 }],
];

function comment(claim, update, at) {
  const doc = { kind: 'progress', signer: { id: key }, task: claim.ref, claimId: claim.id, ...update };
  return {
    id: claim.id + 1, user: { login }, created_at: claim.t, updated_at: iso(at),
    issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/' + claim.id / 2,
    body: '<!-- swarm:progress ' + Buffer.from(JSON.stringify(doc)).toString('base64') + ' -->',
  };
}

test('four runs preserve every check change through the worker, cache and live reader', t => {
  let now = base;
  t.mock.method(Date, 'now', () => now);
  const claims = runs.map(r => claimFor(r.issue));
  const state = {}, current = new Map(), reporters = new Map();
  const transitions = [];
  for (const claim of claims) {
    const board = { progress: (_, update) => {
      transitions.push({ ref: claim.ref, step: update.step, seconds: (now - base) / 1000 });
      current.set(claim.ref, comment(claim, update, now));
    } };
    reporters.set(claim.ref, progressReporter(board, { issue: claim.id / 2 }, { runner: 'codex', checks: ['unit-tests', 'task-1'] }));
  }
  const versions = runs.flatMap(({ times }, i) => times.flatMap((edits, stage) =>
    edits.map((seconds, index) => ({ claim: claims[i], stage, seconds, heartbeat: index > 0 }))));
  // Deliver every recorded edit here to test what the readers can preserve.
  // GitHub timestamps are whole seconds. Sample times advance independently.
  let samples = 0;
  for (const { claim, stage, seconds, heartbeat } of versions.sort((a, b) => a.seconds - b.seconds)) {
    now = base + seconds * 1000;
    if (heartbeat) {
      // Replay the observed renewal without assuming the hosts share one timer.
      current.get(claim.ref).updated_at = iso(now);
    } else {
      const [kind, fields] = stages[stage];
      reporters.get(claim.ref)(kind, fields);
    }
    const rows = pageForReuse('comments', [...current.values()]);
    const at = now + (++samples);
    accept(state, { comments: { at, rows, source: 'pages' } }, at);
    const feed = liveFeed(state.comments.rows, { claims, now: at });
    const row = feed.find(entry => entry.ref === claim.ref);
    assert.equal(feed.length, current.size);
    assert.deepEqual([row.who, row.agent, row.phase, row.step, row.total, row.at],
      [login, 'Codex', stages[stage][0], stage + 2, 6, iso(now)]);
    if (stage === 1 || stage === 2) assert.ok(row.status.includes(stages[stage][1].check));
  }
  assert.equal(samples, 38);
  assert.equal(transitions.length, 20);
  // These are the four changes a replay service must recover in the PRD outage.
  const missed = transitions.filter(r => r.seconds > 230 && r.seconds <= 245);
  assert.deepEqual(missed.map(r => [r.ref, r.step]), [
    ['core/example-566', 4], ['core/example-566', 5], ['core/example-567', 3], ['core/example-566', 6],
  ]);
  const latest = state.comments.at;
  const old = claims.map(claim => comment(claim, { phase: 'writing', status: 'Writing' }, base));
  assert.equal(accept(state, { comments: { at: latest - 1, rows: old } }, latest + 1), false);
  const feed = liveFeed(state.comments.rows, { claims, now: latest + 1 });
  const reservations = new Map(claims.map(c => [c.ref, c]));
  assert.equal([...workingNow(reservations, feed, latest + 1).values()].filter(c => !c.quiet).length, 0);
  assert.equal(freshness(state, latest + 120000).signals, false);
});

test('a failure and release one second apart on the same step are both sent to the board', t => {
  let now = base;
  t.mock.method(Date, 'now', () => now);
  const sent = [];
  const report = progressReporter({ progress: (_, update) => sent.push(update) }, { issue: 534 },
    { runner: 'codex', checks: ['unit-tests'] });
  report('checking', { check: 'unit-tests' });
  report('failed', { check: 'unit-tests' });
  now += 1000;
  report('released');
  now += 60000;
  report.heartbeat();
  assert.deepEqual(sent.map(r => [r.phase, r.step]), [['checking', 3], ['failed', 3], ['released', 3]]);
});
