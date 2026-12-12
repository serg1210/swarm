import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectCard, projectLayers } from '../../../../site/cards.mjs';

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
    pace: { day: 0, week: 0, dayPace: 0, weekPace: 0 }, weekAgents: 1, backlog: 0,
    ...over,
  };
  if (!('current' in (over || {}))) p.current = p.milestones.find((m) => !m.complete) || null;
  return p;
};

test('card shows the next version at a glance', () => {
  const html = projectCard(project());
  const t = text(html);
  assert.match(t, /25% ready/);
  assert.match(t, /v0\.5 Ledger and timers/);
  assert.match(t, /likely in about 6 days/);
  assert.match(t, /See what the swarm shipped in any date range/);
  assert.match(t, /1 of 4 tasks merged/);
  assert.match(t, /2 in review/);
});

test('card is one control that says whether it is open', () => {
  const closed = projectCard(project());
  assert.equal((closed.match(/data-id="core"/g) || []).length, 1);
  assert.match(closed, /<button[^>]*|role="button"/);
  assert.match(closed, /aria-expanded="false"/);
  assert.match(projectCard(project(), { expanded: true }), /aria-expanded="true"/);
});

test('shipped and unplanned projects', () => {
  const done = text(projectCard(project({ milestones: [shipped], current: null })));
  assert.match(done, /Shipped/);
  assert.match(done, /v0\.3 Volunteer basics/);
  const none = text(projectCard(project({ milestones: [], current: null, merged: 3, tasks })));
  assert.match(none, /No version planned yet/);
  assert.match(none, /25%/);
});

test('values from the project are escaped', () => {
  const html = projectCard(project({ name: '<script>x</script>', milestones: [version({ title: '<b>v1</b>' })] }));
  assert.ok(!html.includes('<script>x'));
  assert.ok(!html.includes('<b>v1</b>'));
});

const layers = (html) => [...html.matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/g)];
const attr = (attrs, name) => (attrs.match(new RegExp(`${name}="([^"]*)"`)) || [])[1];

test('details come as closed layers with one-line summaries', () => {
  const html = projectLayers(project());
  const found = layers(html);
  const names = found.map((m) => attr(m[1], 'data-layer'));
  for (const name of ['versions', 'tasks', 'people', 'join']) assert.ok(names.includes(name), `layer ${name}`);
  for (const m of found) {
    assert.ok(!/\bopen\b/.test(m[1].replace(/data-layer="[^"]*"/, '')), `layer ${attr(m[1], 'data-layer')} starts closed`);
    const summary = (m[2].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/) || [])[1];
    assert.ok(summary, `layer ${attr(m[1], 'data-layer')} has a summary`);
    const line = text(summary);
    assert.ok(line.length > 0 && line.length <= 80, `summary "${line}" is one short line`);
  }
});

test('only the requested layer opens', () => {
  const found = layers(projectLayers(project(), { open: 'tasks' }));
  const open = found.filter((m) => /\bopen\b/.test(m[1].replace(/data-layer="[^"]*"/, '')));
  assert.deepEqual(open.map((m) => attr(m[1], 'data-layer')), ['tasks']);
});

test('the tasks layer is short until asked', () => {
  const tasksLayer = (html) => layers(html).find((m) => attr(m[1], 'data-layer') === 'tasks')[2];
  const short = tasksLayer(projectLayers(project(), { open: 'tasks' }));
  assert.ok((short.match(/<li\b/g) || []).length <= 8);
  assert.match(text(short), /Show all/);
  const all = tasksLayer(projectLayers(project(), { open: 'tasks', showAll: true }));
  assert.ok((all.match(/<li\b/g) || []).length >= 12);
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
