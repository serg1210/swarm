import test from 'node:test';
import assert from 'node:assert/strict';
import { projectList, networkFacts } from '../site/swarm-bridge.mjs';
import { mountProjects } from '../site/swarm-projects.mjs';

const repo = 'team/tools', ref = 'core/build', key = repo + '#core';
const now = Date.parse('2027-01-02T12:00:00Z');
const at = new Date(now - 60000).toISOString();
const work = { ref, who: 'Ada', at, claimId: 7, agent: 'Codex', phase: 'writing',
  status: 'Editing', url: 'https://github.com/team/tools/issues/4#issuecomment-8' };
const opened = { repo, ref, who: 'Ada', kind: 'submitted', t: at, pr: 9 };
const merged = { ...opened, kind: 'merged' };

function read(live, { offline = false, events = [], prsFresh = true, syncedAt = now - 60000 } = {}) {
  const project = { id: 'core', key, repo, name: 'Tools', available: true, availabilityKnown: !offline && prsFresh,
    offline, merged: 0, milestones: [], tasks: [
      { ref, title: 'Build <tools>', state: 'w', claim: { who: 'Ada' } },
      { ref: 'core/docs', title: 'Update docs', state: 'o' }
    ] };
  const groups = new Map([[repo, { live, events, syncedAt, prsFresh }]]);
  const model = { projects: [project], groups, now, active: 99 };
  const list = projectList(model);
  return [list, networkFacts(model, {}, list)];
}

test('session totals and observed PRs stay scoped across repeated samples', () => {
  const sessions = Array.from({ length: 5 }, (_, i) => ({ ...work, claimId: i + 1, who: i ? 'Ada' : 'ada' }));
  const [[p], facts] = read([...sessions, ...sessions], { events: [
    opened, merged, opened, merged, { ...merged, unscoped: true, pr: 13 }, { ...merged, repo: 'other/tools', pr: 10 },
    { ...merged, ref: 'other/build', pr: 11 }, { ...opened, pr: 12, t: new Date(now - 86400000).toISOString() }
  ] });
  assert.deepEqual([p.sessionCount, p.count, facts.active], [5, 1, 5]);
  assert.deepEqual(p.recent, { opened: 1, merged: 1, latestMerge: { pr: 9, t: at } });
  assert.equal(p.live.filter(a => a.pr === 9).length, 2);
  assert.equal(read([], { prsFresh: false })[0][0].eligible, false);
});

function mount(t, search) {
  const noop = () => {};
  const location = new URL('https://example.org/' + search);
  for (const [name, value] of Object.entries({
    location, setInterval: noop, window: { addEventListener: noop },
    document: { fonts: { addEventListener: noop }, addEventListener: noop },
    ResizeObserver: class { observe() {} }
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  let html, draws = 0;
  const time = { dateTime: at, dataset: {} };
  const root = { addEventListener: noop, querySelector: () => null,
    querySelectorAll: selector => selector === 'time[datetime]' ? [time] : [],
    getBoundingClientRect: () => ({ x: 0, y: 0 }),
    set innerHTML(value) { html = value; draws++; }, get innerHTML() { return html; } };
  const app = mountProjects(root, { select: noop, storageKey: 'test', desktop: true });
  return { app, root, time, get draws() { return draws; } };
}

test('heartbeats preserve the mounted view, changes redraw it and outages recover', t => {
  const view = mount(t, '?view=project&tab=activity&id=' + encodeURIComponent(key));
  const { app, root, time } = view;
  app.update(...read([work]));
  time.dataset.signal = root.innerHTML.match(/data-signal="([^"]+)"/)[1].replaceAll('&quot;', '"');
  const before = view.draws;
  app.update(...read([{ ...work, at: new Date(now).toISOString() }]));
  assert.equal(view.draws, before);
  assert.equal(time.dateTime, new Date(now).toISOString());
  app.update(...read([{ ...work, at: new Date(now).toISOString() }], { syncedAt: now }));
  assert.equal(view.draws, before);
  const check = { ...work, phase: 'checking', status: 'Unit tests', step: 2, total: 3 };
  app.update(...read([check]));
  assert.match(root.innerHTML, /Build &lt;tools&gt;.*Unit tests.*Codex.*checking.*Step 2 of 3/);
  assert.ok(root.innerHTML.includes('href="' + work.url + '"'));
  app.update(...read([{ ...check, status: 'Lint', step: 4 }]));
  assert.match(root.innerHTML, /Lint/);
  assert.doesNotMatch(root.innerHTML, /Step 4/);
  app.update(...read([work], { offline: true, prsFresh: false }));
  assert.match(root.innerHTML, /Activity unavailable.*Last sync 2027-01-02 11:59/);
  assert.doesNotMatch(root.innerHTML, /0 sessions|data-join|0 merged/);
  app.update(...read([{ ...work, phase: 'stopped' }], { events: [merged] }));
  assert.match(root.innerHTML, /0 sessions/);
  assert.match(root.innerHTML, /1 merged/);
  assert.ok(root.innerHTML.includes('href="https://github.com/team/tools/pull/9"'));
  assert.match(root.innerHTML, /data-join/);
});

test('a reservation is never described as started', () => {
  const project = { id: 'core', key, repo, milestones: [], merged: 0,
    tasks: [{ ref, title: 'Build', state: 'q', claim: { reserved: true } }] };
  const events = [{ repo, ref, t: at, who: 'Ada', kind: 'claimed' }];
  const [view] = projectList({ projects: [project], groups: new Map([[repo, { live: [], events }]]), now });
  assert.equal(view.sessionCount, 0);
  assert.match(view.live[0].text, /reserved/i);
});

test('a stop wins a second-resolution tie in both orders', () => {
  for (const phase of ['stopped', 'submitted', 'held', 'released']) {
    const end = { ...work, phase };
    for (const rows of [[work, end], [end, work]]) {
      const [[p], facts] = read(rows);
      assert.equal(p.sessionCount, 0);
      assert.equal(facts.active, 0);
      const later = { ...work, at: new Date(now).toISOString() };
      assert.equal(read([later, ...rows])[0][0].sessionCount, 1);
    }
  }
});

test('GitHub owner case does not change repo identity', () => {
  const mixed = { ...work, repo: 'Team/Tools' };
  const [[p]] = read([mixed, { ...mixed, project: 'Core', claimId: 8 }, { ...mixed, ref: 'core/Build' }], {
    events: [{ ...opened, repo: mixed.repo }, { ...merged, repo: 'other/tools' }, { ...merged, ref: 'Core/build' }]
  });
  assert.equal(p.sessionCount, 1);
  assert.equal(p.recent.opened, 1);
  assert.equal(p.recent.merged, 0);
});

test('saved launch records do not turn into live sessions', t => {
  const { app, root } = mount(t, '?view=activity');
  for (const phase of ['stopped', 'verified', 'waiting']) {
    app.state.runs[key] = { repo, ref, phase, finished: phase !== 'waiting', agent: 'codex', status: 'Local launch' };
    app.update(...read([]));
    assert.match(root.innerHTML, /No active sessions reported/);
  }
  app.update(...read([work]));
  assert.doesNotMatch(root.innerHTML, /Local launch|Your Codex/);
  assert.match(root.innerHTML, /1 session · 1 contributor/);
});

test('reordered pulses keep the feed mounted and stale PR data keeps only observed outcomes', t => {
  const view = mount(t, '?view=activity');
  const other = { ...work, claimId: 8 };
  view.app.update(...read([work, other]));
  const before = view.draws;
  view.app.update(...read([{ ...other, at: new Date(now).toISOString() }, work], { syncedAt: now }));
  assert.equal(view.draws, before);
  view.app.update(...read([], { events: [merged, merged], prsFresh: false }));
  assert.match(view.root.innerHTML, /1 merged.*PR updates unavailable/);
  assert.doesNotMatch(view.root.innerHTML, /0 opened|data-join/);
});

test('My projects retains the saved run when no public session exists', t => {
  const { app, root } = mount(t, '?view=mine');
  app.state.runs[key] = { repo, ref, agent: 'codex', finished: true, status: 'Local result' };
  app.update(...read([]));
  assert.match(root.innerHTML, /Local result/);
  assert.match(root.innerHTML, /0 sessions/);
});

test('missing observations cannot establish a quiet project or an eligible start', () => {
  const project = { repo, key, id: 'core', available: true, availabilityKnown: true,
    milestones: [], merged: 0, tasks: [{ ref, state: 'o', title: 'Build' }] };
  const model = { projects: [project], groups: new Map(), now };
  const [p] = projectList(model);
  assert.equal(p.sessionCount, null);
  assert.equal(p.prsFresh, false);
  assert.equal(p.eligible, false);
  assert.equal(networkFacts(model, {}).active, null);
});

test('projects sharing a repository see only their own PR numbers and sessions', () => {
  const projects = ['core', 'docs'].map(id => ({
    repo, id, key: repo + '#' + id, merged: 0, milestones: [],
    tasks: [{ ref: id + '/build', title: 'Build', state: 'w' }]
  }));
  const events = [opened, merged, { ...opened, ref: 'docs/build', pr: 10 }];
  const groups = new Map([['Team/Tools', { live: [work], events }]]);
  const [core, docs] = projectList({ projects, groups, now });
  assert.deepEqual([core.sessionCount, core.recent.opened, core.recent.merged], [1, 1, 1]);
  assert.deepEqual([docs.sessionCount, docs.recent.opened, docs.recent.merged], [0, 1, 0]);
  assert.deepEqual(docs.live.map(row => row.pr), [10]);
  assert.equal(docs.recent.latestMerge, null);
});

test('an unavailable repository cannot hide known sessions or imply a complete count', t => {
  const { app, root } = mount(t, '?view=activity');
  const [[core]] = read([work, { ...work, claimId: 8 }]);
  const [[offline]] = read([], { offline: true });
  const remote = { ...offline, id: 'other/tools#remote', name: 'Remote' };
  for (const list of [[core, remote], [remote, core]]) {
    const facts = networkFacts({ groups: new Map() }, {}, list);
    assert.equal(facts.active, null);
    app.update(list, facts);
    assert.match(root.innerHTML, /At least 2 sessions working now/);
    assert.match(root.innerHTML, /Remote.*Activity unavailable/s);
  }
  const [[quiet]] = read([]);
  const list = [quiet, remote];
  app.update(list, networkFacts({ groups: new Map() }, {}, list));
  assert.doesNotMatch(root.innerHTML, /Quiet right now|At least 0 sessions/);
});
