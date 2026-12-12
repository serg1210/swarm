import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadProjects } from '../src/project.mjs';
import { lintRepo } from '../src/lint.mjs';
import { buildBriefing } from '../src/briefing.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function repo({ vision, tasks }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-outcome-'));
  const p = path.join(dir, '.swarm', 'projects', 'game');
  fs.mkdirSync(path.join(p, 'tasks'), { recursive: true });
  const manifest = { name: 'Racing game', description: 'A game.', verify: [{ name: 't', run: 'true' }] };
  if (vision !== undefined) manifest.vision = vision;
  fs.writeFileSync(path.join(p, 'project.json'), JSON.stringify(manifest));
  for (const [id, front] of Object.entries(tasks)) fs.writeFileSync(path.join(p, 'tasks', `${id}.md`), `---\n${front}\n---\n## Goal\n\nDo it.\n`);
  return dir;
}

test('tasks carry outcome and feature, projects carry vision', () => {
  const dir = repo({
    vision: 'The most fun racing game you can fork',
    tasks: {
      physics: 'title: Tune tyre friction\noutcome:   Cars stay on the road at 200 km/h  \nfeature: Car physics',
      plain: 'title: Rename a file',
      blank: 'title: Blank\noutcome:\nfeature: 42',
    },
  });
  const [p] = loadProjects(dir);
  assert.equal(p.vision, 'The most fun racing game you can fork');
  const t = Object.fromEntries(p.tasks.map((x) => [x.id, x]));
  assert.equal(t.physics.outcome, 'Cars stay on the road at 200 km/h');
  assert.equal(t.physics.feature, 'Car physics');
  assert.equal(t.plain.outcome, null);
  assert.equal(t.plain.feature, null);
  assert.equal(t.blank.outcome, null);
  assert.equal(t.blank.feature, null, 'a number is not a feature name');
  const none = loadProjects(repo({ tasks: { a: 'title: A' } }))[0];
  assert.equal(none.vision, null);
});

test('lint accepts vision and bounds outcome and feature', () => {
  assert.deepEqual(lintRepo(repo({ vision: 'Go far', tasks: { a: 'title: A\noutcome: Short and clear\nfeature: Physics' } })), []);
  const long = lintRepo(repo({ vision: 7, tasks: { a: `title: A\noutcome: ${'x'.repeat(121)}`, b: `title: B\nfeature: ${'y'.repeat(61)}` } }));
  const text = long.map((x) => `${x.file}: ${x.problem}`).join('\n');
  assert.match(text, /project\.json: .*vision/);
  assert.match(text, /a\.md: .*outcome/);
  assert.match(text, /b\.md: .*feature/);
  assert.equal(long.length, 3, text);
});

test('site-data carries the new fields', () => {
  const dir = repo({ vision: 'Go far', tasks: { physics: 'title: Tune\noutcome: Cars grip\nfeature: Car physics', plain: 'title: Plain' } });
  const data = JSON.parse(execFileSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'site-data', '--cwd', dir], { encoding: 'utf8' }));
  const p = data.projects.find((x) => x.id === 'game');
  assert.equal(p.vision, 'Go far');
  const t = Object.fromEntries(p.tasks.map((x) => [x.ref, x]));
  assert.equal(t['game/physics'].outcome, 'Cars grip');
  assert.equal(t['game/physics'].feature, 'Car physics');
  assert.equal(t['game/plain'].outcome, null);
});

test('the briefing names what the run will build', () => {
  const now = new Date('2026-11-17T20:00:00Z');
  const base = { project: 'game', projectName: 'Racing game', projectDescription: 'A game.', size: 'S', state: 'open' };
  const brief = (row) => buildBriefing({ decision: { go: true }, registry: [], chosen: ['acme/race#game'], tasksByRepo: { 'acme/race': [{ ...base, ...row }] }, now });
  const b = brief({ ref: 'game/physics', title: 'Tune tyre friction', outcome: 'Cars stay on the road at 200 km/h', feature: 'Car physics' });
  assert.equal(b.next.outcome, 'Cars stay on the road at 200 km/h');
  assert.equal(b.next.feature, 'Car physics');
  assert.equal(b.steps[2], 'Building: Cars stay on the road…');
  for (const line of b.steps) assert.ok(line.split(/\s+/).length <= 7, line);
  const plain = brief({ ref: 'game/plain', title: 'Rename a file' });
  assert.equal(plain.next.outcome, null);
  assert.equal(plain.next.feature, null);
  assert.match(plain.steps[2], /^Accelerating /);
});
