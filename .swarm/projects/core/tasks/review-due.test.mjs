import test from 'node:test';
import assert from 'node:assert/strict';
import { liveProject, pieceTip } from '../../../../site/cards.mjs';
import { projectLayers } from '../../../../site/project-list.mjs';

const now = Date.parse('2026-12-12T18:00:00Z');
const hour = 3_600_000;
const ref = 'demo/fix';
const target = { reviewer: 'Jo-dev', reviewHours: 24 };
const pr = (age, extra = {}) => ({
  ref, n: 9, url: 'https://github.com/org/lib/pull/9', who: 'worker',
  created: new Date(now - age).toISOString(), ...extra,
});
function project(meta, pulls = [], working = new Map()) {
  const p = { id: 'demo', name: 'Demo', tasks: [{ ref, title: 'Fix', size: 'S', state: 'open', ...meta }] };
  return { ...p, ...liveProject(p, { now, pulls, working, forecast: () => null }) };
}
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const tip = p => pieceTip(p.tasks[0]);
// The Tasks tab links the pull request in the project's repository.
const views = p => [tip(p), projectLayers({ ...p, repo: 'org/lib' }, { active: 'Tasks' })];

test('the shared page preview and piece preview show an agreed response target only', async () => {
  const { firstCard } = await import('../../../../site/first.mjs');
  const previews = p => [firstCard([p], '?task=demo%2Ffix'), pieceTip(p.tasks[0])];
  for (const html of previews(project(target))) {
    assert.match(text(html), /@Jo-dev/);
    assert.match(text(html), /24\s*h/i);
  }
  for (const bad of [{}, { reviewer: 'Jo-dev' }, { reviewHours: 24 },
    { ...target, reviewer: '<img src=x>' }, { ...target, reviewHours: '24' }]) {
    for (const html of previews(project(bad))) {
      assert.doesNotMatch(html, /@Jo-dev|<img src=x>|24\s*h/i);
    }
  }
});

test('the current open PR gets a local reminder at the exact target, even after another attempt', () => {
  const closed = pr(99 * hour, { n: 8, closed: new Date(now - 60 * hour).toISOString() });
  for (const reviewHours of [24, 48]) {
    for (const offset of [-1, 0, 1]) {
      const p = project({ ...target, reviewHours }, [closed, pr(reviewHours * hour + offset)]);
      assert.equal(p.tasks[0].state, 'r');
      for (const html of views(p)) {
        assert.match(html, /href="https:\/\/github\.com\/org\/lib\/pull\/9"/);
        if (offset < 0) assert.doesNotMatch(text(html), /check PR/i);
        else {
          assert.match(text(html), /check PR/i);
          assert.doesNotMatch(text(html), /unreviewed|overdue|missed deadline/i);
        }
      }
      // The Tasks tab shows the hint on the PR link. The tip also names who and when.
      if (offset >= 0) {
        assert.match(text(tip(p)), /@Jo-dev/);
        assert.match(text(tip(p)), new RegExp(reviewHours + '\\s*h', 'i'));
      }
    }
  }
});

test('unknown times, malformed metadata and inactive work never trigger reminders', () => {
  const old = pr(72 * hour);
  const end = new Date(now - hour).toISOString();
  const working = new Map([[ref, { who: 'worker', t: old.created }]]);
  for (const p of [
    project({}, [old]), project({ ...target, reviewHours: 1 }, [old]),
    project({ ...target, reviewer: 'bad--login' }, [old]), project(target, [], working),
    ...[{ closed: end }, { merged: end, closed: end }, { created: null },
      { created: 'unknown' }, { created: new Date(now + hour).toISOString() }]
      .map(extra => project(target, [{ ...old, ...extra }])),
  ]) {
    for (const html of views(p)) assert.doesNotMatch(text(html), /check PR/i);
  }
});
