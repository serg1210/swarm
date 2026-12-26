import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewTarget } from '../src/project.mjs';
import { liveProject, pieceTip, responseTarget } from '../site/cards.mjs';
import { projectCard, projectLayers } from '../site/project-list.mjs';
import { firstCard } from '../site/first.mjs';

const ref = 'demo/fix';
const target = { reviewer: 'Jo-dev', reviewHours: 48 };
const now = Date.parse('2026-03-05T08:30:00Z');
const pr = { ref, n: 44, created: '2026-03-03T08:30:00Z', url: 'https://github.com/org/lib/pull/44', who: 'volunteer' };

function board(meta, pulls = [], time = now) {
  const p = { id: 'demo', name: 'Demo', repo: 'org/lib', tasks: [{ ref, title: 'Fix', size: 'S', state: 'open', ...meta }] };
  return { ...p, ...liveProject(p, { pulls, now: time, forecast: ({ tasks }) => tasks }) };
}
const tip = p => pieceTip(p.tasks[0]);
const list = p => projectLayers(p, { active: 'Tasks' });
const views = p => [tip(p), list(p)];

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
  assert.match(projectCard(at), /<button [^>]*data-ref="demo\/fix" tabindex="0"[^>]*aria-controls="task-tip"/);
  for (const html of views(before)) assert.doesNotMatch(html, /Check PR/);
  for (const html of views(at)) {
    assert.equal(html.split(pr.url).length, 2);
    assert.ok(html.includes('href="' + pr.url + '">Check PR #44</a>'));
  }
  // The Tasks list has the link. Only the tip names the reviewer and the target beside it.
  assert.match(tip(at), /@Jo-dev.*48h response target/);
});

test('dates that coerce, lack a time or roll forward cannot trigger a check', () => {
  for (const created of [0, ['2026-03-01T08:30:00Z'], '2026-03-01', '2026-02-30T08:30:00Z', '2026-03-01T24:00:00Z']) {
    for (const html of views(board(target, [{ ...pr, created }]))) assert.doesNotMatch(html, /Check PR/);
  }
});

test('a long-open PR still needs a safe link and escaped author', () => {
  const unsafe = { ...pr, url: 'javascript:alert(1)', who: '<img src=x>' };
  const p = board(target, [unsafe]);
  for (const html of views(p)) {
    assert.doesNotMatch(html, /javascript:|<img/);
    assert.match(html, /&lt;img src=x&gt;/);
  }
  assert.doesNotMatch(tip(p), /<a [^>]*>Check PR/);
  assert.match(tip(p), /#44.*&lt;img src=x&gt;/);
  // The list never reads the snapshot's URL. It links the pull request in the project's repository.
  assert.match(list(p), /<a href="https:\/\/github\.com\/org\/lib\/pull\/44">Check PR #44<\/a>/);
});
