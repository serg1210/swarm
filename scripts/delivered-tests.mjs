// Runs the pinned test of every delivered task, so a later change cannot break it unnoticed (#228).
// Delivered: a signed receipt in .swarm/receipts/<project>/<id>/, or a maintainer delivery archived in
// tasks/delivered/<id>.md. Open tasks are skipped: their tests are expected to fail.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Delivered tests that fail on main because the code moved on, not because it broke. The owner decides
// whether to change the code back or reopen the task with new limits; remove an entry once it passes.
const KNOWN_DRIFT = {
  'core/docs-adopting': 'docs/ADOPTING.md grew to 2727 words with owner-added sections; the test allows 400 to 1200',
  'core/docs-connector': 'docs/CONNECTOR.md grew to 1027 words with owner-added tools and invite flow; the test allows 300 to 900',
};

const root = process.cwd();
const list = dir => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
const files = [];
for (const project of list(path.join(root, '.swarm', 'projects'))) {
  const tasks = path.join('.swarm', 'projects', project, 'tasks');
  const ids = new Set([
    ...list(path.join(root, '.swarm', 'receipts', project)),
    ...list(path.join(root, tasks, 'delivered')).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)),
  ]);
  for (const id of [...ids].sort()) {
    const file = path.join(tasks, id + '.test.mjs');
    if (!fs.existsSync(path.join(root, file))) continue;
    if (KNOWN_DRIFT[`${project}/${id}`]) console.log(`# known drift, not run: ${project}/${id}: ${KNOWN_DRIFT[`${project}/${id}`]}`);
    else files.push(file);
  }
}
// With no files, node --test would fall back to its own discovery and run every test it finds.
if (!files.length) process.exit(0);
const run = spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' });
process.exit(run.status ?? 1);
