import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../src/briefing.mjs';
import { pickWeight } from '../src/pick.mjs';

const row = (project, name, extra = {}) => ({ project, projectName: project, ref: `${project}/${name}`, title: name, size: 'S', state: 'open', outcome: null, feature: null, ...extra });
const current = (project, names) => ({ milestone: 'v2', tasks: names.map((n) => ({ ref: `${project}/${n}`, size: 'S', state: 'open' })), history: [], usdPerUnit: null });
const brief = (rows, boostInputs, chosen = ['org/app#app']) => buildBriefing({ decision: { go: true }, chosen, tasksByRepo: { 'org/app': rows }, boostInputs, now: new Date('2026-12-10T12:00:00Z') });

test('the briefing lists open tasks by the weight a run gives them, then by ref', () => {
  const rows = [
    row('app', 'a-large', { size: 'L' }),
    row('app', 'b-small'),
    row('app', 'c-done', { state: 'done', feature: 'Search' }),
    row('app', 'd-moving', { size: 'M', feature: 'Search' }),
    row('app', 'e-current', { size: 'M' }),
    row('app', 'f-current'),
  ];
  const siblings = rows.map((r) => ({ task: r, state: r.state }));
  const focus = { current: new Set(['app/e-current', 'app/f-current']), next: new Set() };
  const weights = Object.fromEntries(siblings.map((s) => [s.task.title, pickWeight(s, siblings, { focus })]));
  assert.deepEqual(weights, { 'a-large': 1, 'b-small': 3, 'c-done': 3, 'd-moving': 6, 'e-current': 6, 'f-current': 9 });

  const b = brief(rows, { 'org/app#app': current('app', ['e-current', 'f-current']) });
  assert.deepEqual(b.projects[0].examples, ['f-current', 'd-moving', 'e-current']);
  assert.equal(b.next.task, 'app/f-current');
  assert.ok(b.steps.includes('Claim task: f-current'));
});

test('the current milestone of one project leaves the order of another alone', () => {
  const rows = ['app', 'web'].flatMap((p) => [row(p, 'alpha'), row(p, 'zulu')]);
  const b = brief(rows, { 'org/app#app': current('app', ['zulu']) }, ['org/app']);
  const examples = Object.fromEntries(b.projects.map((p) => [p.name, p.examples]));
  assert.deepEqual(examples, { app: ['zulu', 'alpha'], web: ['alpha', 'zulu'] });
});
