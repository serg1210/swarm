// Runs the pinned test of every task that is not open, so a later change cannot break delivered work
// unnoticed (#228). Open: tasks/<id>.md exists and no receipt; those tests are expected to fail. So this
// covers signed receipts, maintainer deliveries archived in tasks/delivered/, and tests with no task file.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { completedTasks } from '../src/project.mjs';

// Delivered tests that fail on main because the code moved on, not because it broke. The owner decides
// whether to change the code back or reopen the task with new limits; remove an entry once it passes.
const KNOWN_DRIFT = {
  'core/docs-adopting': 'docs/ADOPTING.md grew to 2727 words with owner-added sections; the test allows 400 to 1200',
  'core/docs-connector': 'docs/CONNECTOR.md grew to 1027 words with owner-added tools and invite flow; the test allows 300 to 900',
};

const root = process.cwd();
const list = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
const ids = (dir, ext) => list(dir).filter(f => f.endsWith(ext)).map(f => f.slice(0, -ext.length));
const files = [];
for (const project of list(path.join(root, '.swarm', 'projects'))) {
  const tasks = path.join('.swarm', 'projects', project, 'tasks');
  const done = completedTasks(root, project);
  for (const id of new Set([...done, ...ids(path.join(root, tasks, 'delivered'), '.md')])) {
    if (!fs.existsSync(path.join(root, tasks, id + '.test.mjs'))) console.log(`# no pinned test: ${project}/${id}`);
  }
  for (const id of ids(path.join(root, tasks), '.test.mjs')) {
    const ref = `${project}/${id}`;
    if (fs.existsSync(path.join(root, tasks, id + '.md')) && !done.has(id)) continue;
    if (KNOWN_DRIFT[ref]) console.log(`# known drift, not run: ${ref}: ${KNOWN_DRIFT[ref]}`);
    else files.push(path.join(tasks, id + '.test.mjs'));
  }
}
// With no files, node --test would fall back to its own discovery; finding none means something is wrong.
if (!files.length) {
  console.error(`delivered-tests: no delivered task tests found under ${root}`);
  process.exit(1);
}
const reporters = [
  '--test-reporter=spec', '--test-reporter-destination=stdout',
  `--test-reporter=${fileURLToPath(new URL('./clean-stdout.mjs', import.meta.url))}`, '--test-reporter-destination=stderr',
];
const run = spawnSync(process.execPath, ['--test', ...reporters, ...files], { cwd: root, stdio: 'inherit' });
process.exit(run.status ?? 1);
