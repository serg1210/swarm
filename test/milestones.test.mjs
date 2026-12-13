import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { milestoneProgress, throughputSamples, forecastHours, inWords, roadmap, milestoneLine, SIZE_WEIGHT } from '../src/milestones.mjs';
import { lintRepo } from '../src/lint.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date('2026-12-11T18:00:00Z');
const task = (id, size = 'S') => ({ id, ref: `game/${id}`, title: `Do ${id}`, size });
const project = {
  tasks: [task('a'), task('b', 'M'), task('c', 'L'), task('d'), task('e'), task('f')],
  milestones: [
    { id: '1.0', title: 'v1.0 Drivable', benefit: 'Cars you can drive', tasks: ['a', 'b'] },
    { id: '1.1', title: 'v1.1 Pretty', benefit: 'Adds 4K vehicle textures', tasks: ['c', 'd', 'ghost'] },
  ],
};

test('progress is weighted by size and limited to the milestone', () => {
  assert.deepEqual(SIZE_WEIGHT, { S: 1, M: 2, L: 3 });
  const done = new Set(['a', 'c', 'e']);
  const [one, two] = milestoneProgress(project, (t) => (done.has(t.id) ? 'done' : t.id === 'd' ? 'review' : 'open'));
  assert.equal(one.percent, 33, 'S done of S+M');
  assert.equal(one.done, 1);
  assert.equal(one.total, 2);
  assert.equal(one.complete, false);
  assert.equal(two.percent, 75, 'L done of L+S');
  assert.equal(two.total, 2, 'a task id that does not exist is not counted');
  assert.equal(two.inReview, 1);
  assert.equal(two.benefit, 'Adds 4K vehicle textures');
  // Adding tasks to the backlog does not move a milestone's percentage.
  const grown = { ...project, tasks: [...project.tasks, task('g'), task('h'), task('i')] };
  assert.equal(milestoneProgress(grown, (t) => (done.has(t.id) ? 'done' : 'open'))[1].percent, 75);
});

test('throughput samples count merges per hour, idle hours included', () => {
  const s = throughputSamples(['2026-12-11T17:59:00Z', '2026-12-11T17:01:00Z', '2026-12-11T15:30:00Z', '2026-11-01T00:00:00Z', '2027-01-01T00:00:00Z'], { now, hours: 4 });
  assert.deepEqual(s, [0, 1, 0, 2]);
});

test('forecasts are ranges from the real pace', () => {
  assert.deepEqual(forecastHours(0, [0, 1]), { likely: 0, conservative: 0 });
  assert.equal(forecastHours(3, [0, 0, 0]), null, 'no pace, no forecast');
  const steady = forecastHours(5, [1]);
  assert.deepEqual(steady, { likely: 5, conservative: 5 });
  const bursty = forecastHours(4, [0, 0, 0, 2]);
  assert.ok(bursty.likely <= bursty.conservative);
  assert.ok(bursty.likely >= 2 && bursty.likely <= 16, String(bursty.likely));
  assert.deepEqual(forecastHours(4, [0, 0, 0, 2]), bursty, 'same data, same forecast');
  assert.equal(forecastHours(10, [0, 0, 1], { maxHours: 5 }).conservative, 5);
});

test('forecasts read as words', () => {
  assert.equal(inWords(null), null);
  assert.equal(inWords(0), 'now');
  assert.equal(inWords(1), 'within the hour');
  assert.equal(inWords(8), 'in about 8 hours');
  assert.equal(inWords(72), 'in about 3 days');
  assert.equal(inWords(24 * 30), 'in about 4 weeks');
});

test('the roadmap: current milestone, cumulative forecasts, backlog', () => {
  const done = new Set(['a', 'b']);
  const hourly = Array.from({ length: 10 }, (_, i) => new Date(now.getTime() - (i + 0.5) * 3_600_000).toISOString());
  const plan = roadmap(project, { state: (t) => (done.has(t.id) ? 'done' : 'open'), mergedAt: hourly, now });
  assert.equal(plan.current, '1.1');
  assert.equal(plan.backlog, 2, 'e and f are open and in no milestone');
  const [one, two] = plan.milestones;
  assert.equal(one.complete, true);
  assert.deepEqual([one.forecast.likely, one.forecast.conservative], [0, 0]);
  assert.ok(two.forecast.likely >= 2, 'two open tasks take at least two hours at one merge an hour');
  assert.equal(milestoneLine(one), '100% ready, shipped. Cars you can drive');
  assert.match(milestoneLine(two), /^0% ready, likely (in about \d+ hours|within the hour)\. Adds 4K vehicle textures$/);
  const idle = roadmap(project, { state: () => 'open', now });
  assert.equal(milestoneLine(idle.milestones[0]), '0% ready, no pace yet. Cars you can drive');
  assert.equal(roadmap({ tasks: [task('a')] }, { state: () => 'open', now }).current, null);
});

function repo(manifest, ids = ['a', 'b']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-ms-'));
  const p = path.join(dir, '.swarm', 'projects', 'game');
  fs.mkdirSync(path.join(p, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(p, 'project.json'), JSON.stringify({ name: 'Game', verify: [{ name: 't', run: 'true' }], ...manifest }));
  for (const id of ids) fs.writeFileSync(path.join(p, 'tasks', `${id}.md`), `---\ntitle: ${id}\nsize: S\n---\nDo it.\n`);
  return dir;
}

test('lint checks milestones', () => {
  assert.deepEqual(lintRepo(repo({ milestones: [{ id: '1.0', benefit: 'Drive', tasks: ['a'], target: '2026-12-31' }] })), []);
  const text = (m) => lintRepo(repo({ milestones: m })).map((x) => x.problem).join('\n');
  assert.match(text('nope'), /must be a list/);
  assert.match(text([{ benefit: 'x', tasks: ['a'] }]), /needs an "id"/);
  assert.match(text([{ id: '1', tasks: ['a'] }]), /needs a "benefit"/);
  assert.match(text([{ id: '1', benefit: 'x'.repeat(121), tasks: ['a'] }]), /longer than 120/);
  assert.match(text([{ id: '1', benefit: 'x', tasks: [] }]), /needs "tasks"/);
  assert.match(text([{ id: '1', benefit: 'x', tasks: ['zz'] }]), /"zz", which does not exist/);
  assert.match(text([{ id: '1', benefit: 'x', tasks: ['a'] }, { id: '2', benefit: 'y', tasks: ['a'] }]), /in both milestone "1" and milestone "2"/);
  assert.match(text([{ id: '1', benefit: 'x', tasks: ['a'] }, { id: '1', benefit: 'y', tasks: ['b'] }]), /listed twice/);
  assert.match(text([{ id: '1', benefit: 'x', tasks: ['a'], target: 'someday' }]), /target must be a date/);
});

test('the ten-task limit applies to each release independently', () => {
  const ids = Array.from({ length: 11 }, (_, i) => `t${i}`);
  const release = (id, tasks) => ({ id, benefit: 'Play', tasks });
  const split = [release('1', ids.slice(0, 10)), release('2', ids.slice(10))];
  assert.deepEqual(lintRepo(repo({ milestones: split }, ids)), []);
  const [problem] = lintRepo(repo({ milestones: [release('1', ids)] }, ids));
  assert.equal(problem.problem, 'milestone "1" has 11 tasks; split it so each version ships within about a week (10 at most)');
});

test('milestones accept only known stages and well-formed HTTPS demos without credentials', () => {
  const errors = (stage, demo) => lintRepo(repo({ milestones: [{ id: '1', tasks: ['a'], benefit: 'Play', stage, demo }] }))
    .map((item) => item.problem);
  for (const stage of ['playable', 'vertical-slice', 'alpha', 'beta', '1.0']) {
    assert.deepEqual(errors(stage, 'https://example.org/play?a=1&b=2'), []);
  }
  assert.deepEqual(errors(1), ['milestone "1": stage must be one of playable, vertical-slice, alpha, beta, 1.0']);
  for (const demo of [null, 'https://', 'https:///example.org', 'https://user:pass@example.org', 'https://bad host', 'http://example.org']) {
    assert.deepEqual(errors('alpha', demo), ['milestone "1": demo must be an https:// address']);
  }
  const [m] = milestoneProgress(project, () => 'open');
  assert.equal(m.stage, null);
  assert.equal(m.demo, null);
});

test('site-data and stats carry the milestones', () => {
  const demo = 'https://example.org/play?a=1&b=2';
  const dir = repo({ milestones: [{ id: '1.0', title: 'v1.0', benefit: 'Drive', tasks: ['a', 'b'], stage: 'beta', demo }] }, ['a', 'b', 'c']);
  const data = JSON.parse(execFileSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'site-data', '--cwd', dir], { encoding: 'utf8' }));
  const p = data.projects[0];
  assert.equal(p.currentMilestone, '1.0');
  assert.equal(p.backlog, 1);
  assert.equal(p.milestones[0].total, 2);
  assert.equal(p.milestones[0].stage, 'beta');
  assert.equal(p.milestones[0].demo, demo);
  assert.equal(p.milestone.line, '0% ready, no pace yet. Drive');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-ms-home-'));
  const text = execFileSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'stats', '--cwd', dir], { encoding: 'utf8', env: { ...process.env, SWARM_HOME: home } });
  assert.match(text, /░{20}  0% v1\.0/);
  assert.match(text, /no pace yet\. At 100%: Drive/);
});

test("Swarm's own milestones are valid", () => {
  assert.deepEqual(lintRepo(root), []);
});
