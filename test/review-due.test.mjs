import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewTarget } from '../src/project.mjs';
import { liveProject, pieceTip, projectLayers, responseTarget, swarmMap } from '../site/cards.mjs';
import { projectLayers as projectTabs } from '../site/project-list.mjs';
import { firstCard } from '../site/first.mjs';

const ref = 'demo/fix';
const target = { reviewer: 'Jo-dev', reviewHours: 48 };
const now = Date.parse('2026-03-05T08:30:00Z');
const pr = { ref, n: 44, created: '2026-03-03T08:30:00Z', url: 'https://github.com/org/lib/pull/44', who: 'volunteer' };

function board(meta, pulls = [], time = now) {
  const p = { id: 'demo', tasks: [{ ref, title: 'Fix', size: 'S', state: 'open', ...meta }] };
  return { ...p, ...liveProject(p, { pulls, now: time, forecast: ({ tasks }) => tasks }) };
}
// The Tasks tab on the page. It links the pull request in the project's repository.
const tasksTab = p => projectTabs({ name: 'Demo', repo: 'org/lib', ...p }, { active: 'Tasks' });
const views = p => [pieceTip(p.tasks[0]), projectLayers(p, { open: 'tasks' }), tasksTab(p)];

test('the page accepts the same response agreements as the CLI', () => {
  const examples = [{}, Object.create(target), { reviewer: 'Jo' }, { reviewHours: 24 },
    ...['a', '3', 'a-2-Z', 'a'.repeat(39), 'a'.repeat(40), '', '-a', 'a-', 'a--b', 'é', '@a', '<b>', ['a']]
      .map(reviewer => ({ ...target, reviewer })),
    ...[24, 48, '24', [48], 0, 72, null].map(reviewHours => ({ ...target, reviewHours }))];
  for (const meta of examples) {
    assert.equal(Boolean(responseTarget(meta)), Boolean(reviewTarget(meta)), JSON.stringify(meta));
  }
});

test('an agreement refers to PR creation and old snapshots never infer it from a volunteer', () => {
  const p = board(target);
  for (const html of [firstCard([p]), pieceTip(p.tasks[0])]) {
    assert.match(html, /@Jo-dev.*48 hours.*PR creation/);
  }
  const old = board({});
  for (const html of [firstCard([old]), pieceTip(old.tasks[0]), ...views(board({}, [pr]))]) {
    assert.doesNotMatch(html, /@|response target|Check PR/);
  }
});

test('refreshing across the target keeps the same current PR, forecast inputs and keyboard link', () => {
  const earlier = { ...pr, n: 43, created: '2026-03-01T08:30:00Z' };
  const pulls = [{ ...earlier, ref: 'demo/other' }, { ...earlier, closed: pr.created }, pr];
  const before = board({ ...target, checkPR: true }, pulls, now - 1);
  const at = board(target, pulls);
  assert.deepEqual(at.forecast, before.forecast);
  assert.equal(at.tasks[0].pr, pr);
  assert.match(swarmMap(at.tasks), /role="button" tabindex="0".*aria-controls="task-tip"/);
  for (const p of [before, at]) {
    assert.match(projectLayers(p, { open: 'tasks' }), /<a id="task-pr-44" href=/);
    assert.doesNotMatch(pieceTip(p.tasks[0]), /id="task-pr-44"/);
  }
  for (const html of views(before)) assert.doesNotMatch(html, /Check PR|@Jo-dev|response target/);
  for (const html of views(at)) {
    assert.equal(html.split(pr.url).length, 2);
    assert.ok(html.includes('href="' + pr.url + '">Check PR #44</a>'));
    assert.match(html, /@Jo-dev.*48h response target/);
  }
  // In the Tasks tab the reviewer and the hours sit beside the PR link.
  assert.match(tasksTab(at), />Check PR #44<\/a>[^<]*<span[^>]*>@Jo-dev · 48h response target<\/span>/);
});

test('dates that coerce, lack a time or roll forward cannot trigger a check', () => {
  for (const created of [0, ['2026-03-01T08:30:00Z'], '2026-03-01', '2026-02-30T08:30:00Z', '2026-03-01T24:00:00Z']) {
    for (const html of views(board(target, [{ ...pr, created }]))) assert.doesNotMatch(html, /Check PR/);
  }
});

test('a long-open PR still needs a safe link and escaped author', () => {
  const unsafe = { ...pr, url: 'javascript:alert(1)', who: '<img src=x>' };
  const p = board(target, [unsafe]);
  for (const html of [pieceTip(p.tasks[0]), projectLayers(p, { open: 'tasks' })]) {
    assert.doesNotMatch(html, /javascript:|<img|<a [^>]*>Check PR/);
    assert.match(html, /#44.*&lt;img src=x&gt;/);
  }
  // The Tasks tab never reads the snapshot's URL. It builds the link from the project's repository.
  const tab = tasksTab(p);
  assert.doesNotMatch(tab, /javascript:|<img/);
  assert.match(tab, /&lt;img src=x&gt; <a href="https:\/\/github\.com\/org\/lib\/pull\/44">Check PR #44<\/a>.*@Jo-dev · 48h response target/);
});

test('the Tasks tab adds the reminder only to an open PR with a valid agreement', () => {
  const row = change => tasksTab({ id: 'demo', tasks: [{ ref, title: 'Fix', state: 'r', checkPR: true,
    pr: { n: 44, who: 'volunteer' }, ...target, ...change }] });
  assert.match(row({}), />Check PR #44<\/a>.*@Jo-dev · 48h response target/);
  assert.match(row({ reviewHours: 24 }), />Check PR #44<\/a>.*@Jo-dev · 24h response target/);
  for (const change of [{ checkPR: false }, { state: 'w' }, { state: 'm' }, { pr: { n: 0, who: 'volunteer' } },
    { reviewHours: '48' }, { reviewHours: 72 }, { reviewer: undefined }, { reviewer: 'bad--login' }, { reviewer: '<img src=x>' }]) {
    assert.doesNotMatch(row(change), /Check PR|@|response target|<img/, JSON.stringify(change));
  }
});
