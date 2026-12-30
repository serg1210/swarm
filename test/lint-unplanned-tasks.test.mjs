// `swarm lint` counts the ready tasks no milestone lists, in one warning per project.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { finish } from './receipt-fixture.mjs';
import { lintRepo, unplannedTaskWarnings } from '../src/lint.mjs';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-unplanned-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const milestone = (...tasks) => ({ id: 'one', benefit: 'Find your way', tasks });

/** tasks: { id: status } in one project, "city". */
function repo(tasks, milestones) {
  const root = fs.mkdtempSync(path.join(dir, 'repo-'));
  const base = path.join(root, '.swarm/projects/city');
  fs.mkdirSync(path.join(base, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(base, 'project.json'), JSON.stringify({ name: 'City', verify: [{ name: 'unit', run: 'true' }], milestones }));
  for (const [id, status] of Object.entries(tasks)) fs.writeFileSync(path.join(base, 'tasks', `${id}.md`), `---\ntitle: ${id}\nstatus: ${status}\npaths: ["src/${id}.mjs"]\n---\n${id}\n`);
  return root;
}
const file = '.swarm/projects/city/project.json';
const lint = (root) => spawnSync(process.execPath, [bin, 'lint'], { cwd: root, encoding: 'utf8', env: { ...process.env, SWARM_HOME: path.join(dir, 'home'), SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1' } });

test('only unfinished ready tasks outside every milestone are counted, as a warning', () => {
  const root = repo({ alpha: 'ready', golf: 'ready', echo: 'ready', delta: 'ready', beta: 'ready', charlie: 'ready', foxtrot: 'draft', hotel: 'blocked' },
    [milestone('alpha'), { ...milestone('golf'), id: 'two' }]);
  assert.deepEqual(unplannedTaskWarnings(root), [{ file, problem: '4 ready tasks are in no milestone: beta, charlie, delta and 1 more' }]);
  // A signed, merged receipt finishes a task.
  for (const id of ['beta', 'charlie', 'delta']) finish(root, 'city', id);
  assert.deepEqual(unplannedTaskWarnings(root), [{ file, problem: '1 ready task is in no milestone: echo' }]);
  assert.deepEqual(lintRepo(root), []);
  const res = lint(root);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout + res.stderr, /city\/project\.json: 1 ready task is in no milestone: echo/);
  finish(root, 'city', 'echo');
  assert.deepEqual(unplannedTaskWarnings(root), []);
});

test('no milestones means no warning, and malformed ones or a broken project do not throw', () => {
  for (const none of [undefined, [], 'soon']) assert.deepEqual(unplannedTaskWarnings(repo({ alpha: 'ready' }, none)), []);
  assert.equal(unplannedTaskWarnings(repo({ alpha: 'ready' }, [null, { tasks: 'alpha' }])).length, 1);
  const root = repo({ alpha: 'ready' }, [milestone('alpha')]);
  fs.writeFileSync(path.join(root, file), '{');
  assert.deepEqual(unplannedTaskWarnings(root), []);
  const res = lint(root);
  assert.equal(res.status, 1);
  assert.match(res.stdout + res.stderr, /not valid JSON/);
});
