import test from 'node:test';
import assert from 'node:assert/strict';
import { mountProjects } from '../../../../site/swarm-projects.mjs';
import { projectList } from '../../../../site/swarm-bridge.mjs';

test('real project screens separate sessions from people and keep recent work in view', t => {
  const noop = () => {};
  const globals = { setInterval: noop, window: { addEventListener: noop }, document: { hidden: false, fonts: { addEventListener: noop }, addEventListener: noop },
    ResizeObserver: class { observe() {} }, location: new URL('https://example.org/swarm/') };
  for (const [k, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value, configurable: true });
    t.after(() => old ? Object.defineProperty(globalThis, k, old) : delete globalThis[k]);
  }
  const repo = 'org/app', ref = 'core/fix', at = new Date(Date.now() - 5000).toISOString();
  const p = { id: 'core', project: 'core', name: 'Core', key: repo + '#core', repo, available: true,
    availabilityKnown: true, merged: 0, milestones: [], tasks: [{ ref, title: 'Check inputs', state: 'w', claim: { who: 'sam' } }] };
  const live = [{ ref, who: 'sam', claimId: 1, agent: 'Codex', phase: 'checking', status: 'Running check: unit-tests',
    step: 3, total: 6, at, url: 'https://github.com/org/app/issues/2#issuecomment-11' },
    { who: 'Sam', project: 'core', direct: true, key: '21', ref: 'core/session-21', agent: 'Claude', phase: 'coding', at }];
  const events = [{ repo, ref, who: 'sam', t: at, kind: 'submitted', pr: 12 },
    { repo, ref, who: 'sam', t: at, kind: 'merged', pr: 12 }];
  function render(params, rows, offline = false) {
    location.search = params;
    const root = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ x: 0, y: 0 }) };
    const app = mountProjects(root, { select: noop, storageKey: 'fixture', desktop: true });
    const tasks = rows.length ? p.tasks : [{ ref, title: 'Check inputs', state: 'm' }];
    app.update(projectList({ projects: [{ ...p, tasks, offline, merged: rows.length ? 0 : 1, reviewsUnknown: offline }], groups: new Map([[repo, { live: rows, events }]]) }));
    return root.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  }
  const detail = '?view=project&id=' + encodeURIComponent(p.key);
  const explore = render('?view=explore', live);
  const project = render(detail, live);
  const activity = render(detail + '&tab=activity', live);
  const quiet = render(detail, []);
  const stale = render('?view=explore', [], true);
  for (const html of [explore, project]) {
    assert.match(html, /2 (?:active )?sessions/i);
    assert.match(html, /1 contributor\b/i);
  }
  assert.match(activity, /Codex/);
  assert.match(activity, /unit-tests/);
  assert.match(activity, /3\s*(?:of|\/)\s*6/i);
  assert.match(quiet, /24\s*(?:h|hours)/i);
  assert.match(quiet, /1 (?:PR )?merged/i);
  assert.match(stale, /activity unavailable/i);
  assert.doesNotMatch(stale, /0 (?:active )?sessions/i);
});
