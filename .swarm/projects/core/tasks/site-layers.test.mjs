import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectCard, projectLayers, tabs } from '../../../../site/project-list.mjs';

// The page drew this design with cards and <details> layers from site/cards.mjs. It now draws a row
// per project and one tab at a time from site/project-list.mjs. These tests follow what the page shows.
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const task = (n, state) => ({ ref: `core/t${n}`, title: `Task ${n}`, outcome: `Outcome ${n}`, state, size: 'S' });
const version = (over) => ({
  id: '0.5', title: 'v0.5 Ledger and timers', benefit: 'See what the swarm shipped in any date range',
  percent: 25, done: 1, total: 4, review: 2, working: 0, complete: false,
  forecast: { likely: 6, likelyText: 'in about 6 days', conservative: 11, conservativeText: 'in about 11 days' },
  tasks: [task(1, 'm'), task(2, 'r'), task(3, 'r'), task(4, 'o')],
  ...over,
});
const shipped = version({ id: '0.3', title: 'v0.3 Volunteer basics', benefit: 'Basics', percent: 100, done: 10, total: 10, review: 0, complete: true, forecast: null });
const later = version({ id: '0.6', title: 'v0.6 Codex quota', benefit: 'Codex reserve', percent: 0, done: 0, total: 1, review: 0, tasks: [task(9, 'o')] });

const tasks = Array.from({ length: 12 }, (_, i) => task(i + 1, ['m', 'r', 'o', 'w'][i % 4]));
const project = (over) => {
  const p = {
    id: 'core', name: 'Swarm core', vision: 'Leftover quota becomes verified work', description: 'The CLI',
    tasks, merged: 3, review: 3, working: 3, open: 3,
    milestones: [shipped, version(), later],
    stats: { workers: [{ id: 'abc', handle: 'serg1210', runners: ['claude'], tasks: 3, linesChanged: 100, costUsd: 1 }] },
    ...over,
  };
  if (!('current' in (over || {}))) p.current = p.milestones.find((m) => !m.complete) || null;
  return p;
};
const pane = (p, active, options) => projectLayers(p, { active, ...options });

test('the open project shows the next version at a glance', () => {
  const overview = text(pane(project(), 'Overview'));
  assert.match(overview, /See what the swarm shipped in any date range/);
  assert.match(overview, /likely in about 6 days/);
  const versions = text(pane(project(), 'Versions'));
  assert.match(versions, /Next goal v0\.5 Ledger and timers · 1\/4 done/);
  assert.match(versions, /See what the swarm shipped in any date range/);
  assert.match(versions, /likely in about 6 days/);
});

test('a project row is one control that says whether it is open', () => {
  const closed = projectCard(project());
  assert.equal((closed.match(/id="project-core"/g) || []).length, 1);
  assert.match(closed, /<button[^>]*id="project-core" aria-expanded="false"/);
  assert.match(projectCard(project(), [], false, 'radar', { expanded: true }), /id="project-core" aria-expanded="true"/);
});

test('shipped and unplanned projects', () => {
  const done = text(pane(project({ milestones: [shipped], current: null }), 'Versions'));
  assert.match(done, /Done v0\.3 Volunteer basics · 10\/10 done/);
  const none = project({ milestones: [], current: null });
  assert.match(text(pane(none, 'Versions')), /No versions planned/);
  assert.match(text(projectCard(none)), /3 \/ 12 done/);
  assert.match(projectCard(none), /width:25%/);
});

test('values from the project are escaped', () => {
  const p = project({ name: '<script>x</script>', milestones: [version({ title: '<b>v1</b>' })] });
  for (const html of [projectCard(p), ...tabs.map((active) => pane(p, active))]) {
    assert.ok(!html.includes('<script>x'));
    assert.ok(!html.includes('<b>v1</b>'));
  }
  assert.match(pane(p, 'Versions'), /&lt;b&gt;v1&lt;\/b&gt;/);
});

test('details come as named tabs', () => {
  for (const name of ['Versions', 'Tasks', 'Builders', 'Contribute']) assert.ok(tabs.includes(name), `tab ${name}`);
  const html = pane(project(), 'Overview');
  for (const name of tabs) assert.match(html, new RegExp(`<button[^>]*id="tab-${name}" role="tab"[^>]*>${name}</button>`));
});

test('only the requested tab opens', () => {
  for (const active of tabs) {
    const html = pane(project(), active);
    const open = [...html.matchAll(/id="tab-(\w+)" role="tab" aria-selected="true"/g)].map((m) => m[1]);
    assert.deepEqual(open, [active]);
    assert.equal((html.match(/role="tabpanel"/g) || []).length, 1);
  }
  assert.doesNotMatch(text(pane(project(), 'Tasks')), /v0\.5 Ledger and timers/);
  assert.doesNotMatch(text(pane(project(), 'Versions')), /Work on this/);
});

test('the tasks tab is short until asked', () => {
  const rows = (html) => (html.match(/<li\b/g) || []).length;
  const short = pane(project(), 'Tasks');
  assert.ok(rows(short) <= 8);
  assert.match(text(short), /Show all/);
  assert.ok(rows(pane(project(), 'Tasks', { expanded: true })) >= 12);
});

const page = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');

test('the page uses the cards instead of the long list', () => {
  assert.match(page, /from '\.\/cards\.mjs'/);
  assert.match(page, /projectCard\(/);
  assert.match(page, /projectLayers\(/);
  assert.ok(!/<tbody id="rows"/.test(page), 'projects table is gone');
  assert.ok(!/<section[^>]*id="detail"/.test(page), 'stacked detail section is gone');
});

const luminance = (hex) => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('the page stays light', () => {
  assert.ok(!/prefers-color-scheme:\s*dark/.test(page), 'no dark color scheme');
  for (const v of ['--paper', '--panel', '--cmd-bg']) {
    const hex = (page.match(new RegExp(`${v}:\\s*(#[0-9a-fA-F]{3,6})`)) || [])[1];
    assert.ok(hex, `${v} is set`);
    assert.ok(luminance(hex) > 0.6, `${v} (${hex}) is light`);
  }
});
