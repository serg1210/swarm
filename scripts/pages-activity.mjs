// Only main builds the public Pages feed. No secrets or full API responses enter the artifact.
import fs from 'node:fs';
import { home } from '../src/catalog-entries.mjs';
import { markPublished, publishedTasks, readPages } from '../src/board/task-logs.mjs';
import { pathToFileURL } from 'node:url';
import { feeds, readActivity } from '../site/activity.mjs';
import { stampModules } from './site-modules.mjs';

async function get(path) {
  const response = await fetch('https://api.github.com/repos/serg1210/swarm' + path, {
    redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + process.env.GH_TOKEN },
  });
  if (!response.ok) throw Error('GitHub returned ' + response.status);
  return response.json();
}

// The live feed includes only recently updated closed PRs. Read the full
// history once on Pages, never once per visitor. Keep one merge per task.
export async function mergeStats(request, projects) {
  const at = Date.now();
  const rows = await readPages('/pulls?state=closed&sort=created&direction=asc&per_page=100', request);
  const refs = new Set(projects.filter(p => (p.repo || home) === home)
    .flatMap(p => (p.tasks || []).map(t => t.ref)));
  const tasks = new Map();
  let total = 0;
  for (const row of rows) {
    if (row.state !== 'closed' || row.merged_at === undefined) throw Error('Incomplete PR history');
    if (row.merged_at === null) continue;
    if (!Number.isFinite(Date.parse(row.merged_at))) throw Error('Missing merge date');
    total++;
    const ref = /^swarm\/([^/]+\/[^/]+)\/[0-9a-f]+$/.exec(row.head?.ref)?.[1];
    if (row.base?.ref !== 'main' || !refs.has(ref)) continue;
    const prior = tasks.get(ref);
    if (!prior || Date.parse(row.merged_at) < Date.parse(prior.merged)) {
      tasks.set(ref, { ref, n: row.number, merged: row.merged_at, who: row.user?.login });
    }
  }
  return { at, total, tasks: [...tasks.values()] };
}

export async function withActivity(ledger, request = get) {
  const activity = {};
  await Promise.all(feeds.map(async kind => {
    const at = Date.now();
    try {
      activity[kind] = { at, rows: await readActivity(kind, request, at) };
    } catch {
      // A missing section is unknown. Never publish an invented empty list.
      console.warn('::warning::Could not refresh ' + kind + '. Browsers will retry GitHub directly.');
    }
  }));
  const snapshot = { ...ledger, activity };
  delete snapshot.merges;
  try {
    snapshot.merges = await mergeStats(request, ledger.projects || []);
  } catch {
    console.warn('::warning::Could not verify GitHub merge history.');
  }
  const local = p => (p.repo || home) === home && p.tasks?.some(t => t.state === 'open');
  if (!ledger.projects?.some(local)) return snapshot;
  let logs;
  try {
    logs = await publishedTasks(request);
  } catch {
    console.warn('::warning::Could not verify published task logs. Task availability is unknown.');
  }
  const projects = ledger.projects.map(p => local(p) ? { ...p, tasks: markPublished(p.tasks, logs) } : p);
  return { ...snapshot, projects };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.GH_TOKEN || process.env.GITHUB_REPOSITORY !== 'serg1210/swarm' ||
      process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Expected the upstream Pages job on main');
  const file = new URL('../site/data.json', import.meta.url);
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify(await withActivity(ledger)));
  stampModules(new URL('../site/', import.meta.url)); // the last step before the upload
}
