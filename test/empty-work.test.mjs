import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../src/briefing.mjs';
import { firstPreview, renderFirst } from '../src/first.mjs';
import { nextOffers } from '../src/offers.mjs';
import { openTasks } from '../src/worker.mjs';
import { loadProject } from '../src/project.mjs';
import { fileURLToPath } from 'node:url';

const repo = 'a/repo';
const id = repo + '#app';
const empty = overrides => buildBriefing({
  decision: { go: true }, registry: [{ repo, name: 'Tools', project: 'app' }],
  chosen: [id], tasksByRepo: { [repo]: [] }, ...overrides,
});

test('empty queues offer review and discovery without starting a job', () => {
  const brief = empty();
  assert.equal(brief.willRun, false);
  assert.equal(brief.next, null);
  assert.match(brief.text.join(' '), /review.*refactor/i);
  assert.deepEqual(brief.after.map(o => o.kind), ['review', 'discover', 'invite']);
  assert.deepEqual(brief.after[0].action, { open: 'https://github.com/a/repo/pulls' });
  assert.match(brief.after[1].action.copy, /duplicates.*refactor.*verification/);
  assert.ok(brief.after.every(o => o.action.tool !== 'swarm_donate'));
  const busy = empty({ activity: { [id]: { finishing: 1 } } });
  assert.equal(busy.text.at(-1), '1 submission awaiting review');
});

test('work always wins, and a quota, connectivity or access problem never counts as an empty queue', () => {
  for (const opts of [
    { decision: { go: false } }, { tasksByRepo: { [repo]: { error: 'offline' } } },
    { access: { [repo]: { ok: false, reason: 'no access' } } }, { chosen: ['other/project'] },
    { tasksByRepo: { [repo]: [{ project: 'app', title: 'Ready', state: 'open', ref: 'app/t', size: 'S' }] } },
  ]) {
    const b = empty(opts);
    assert.ok(!b.after.some(o => ['review', 'discover'].includes(o.kind)));
    assert.doesNotMatch(b.steps.join(' '), /suggest a refactor/);
  }
  const brief = empty();
  for (const url of ['https://github.com/other/repo', 'https://example.org/', 'javascript:bad']) {
    const projects = [{ ...brief.projects[0], url }];
    assert.equal(nextOffers({ briefing: { ...brief, projects } })[0].kind, 'invite');
  }
});

test('first points at an existing submission on the requested repository without inventing a command', () => {
  const claimed = { state: 'claimed', github: repo, claims: [
    { submitted: true, mine: true, number: 4 }, { number: 3 }, { submitted: true, number: '7' }, { submitted: true, number: 9 },
  ] };
  const preview = firstPreview([claimed]);
  assert.equal(preview.task, null);
  assert.match(renderFirst(preview), /Review https:\/\/github.com\/a\/repo\/pull\/9 /);
  for (const rows of [[], [claimed], [{ ...claimed, github: '../bad' }]]) {
    const p = firstPreview(rows);
    assert.equal(p.start, undefined);
    assert.match(p.reason, /missing test or small refactor/);
    assert.doesNotMatch(p.reason, /--start|\.\.\/bad|check back/i);
  }
});

test('all five pilot tasks use normal automatic selection as soon as published', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const project = loadProject(root, 'core');
  const ids = ['proposal-guide', 'phone-invite', 'pilot-links', 'pilot-referrals', 'setup-fallback'];
  const tasks = project.tasks.filter(t => ids.includes(t.id));
  assert.equal(tasks.length, 5);
  // Use an empty receipt directory so this remains true after a volunteer finishes one.
  const rows = openTasks([{ ...project, tasks }], '/nonexistent', new Map());
  assert.ok(rows.every(r => r.state === 'open'));
  assert.equal(new Set(tasks.flatMap(t => t.paths)).size, tasks.flatMap(t => t.paths).length);
});
