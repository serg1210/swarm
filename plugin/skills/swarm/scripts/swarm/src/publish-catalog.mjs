import { markPublished, publishedTasks } from './board/task-logs.mjs';
import { catalogEntries, currentRepository, home } from './catalog-entries.mjs';
import { catalogSnapshot } from './catalog-snapshot.mjs';
import { publicTasks } from './catalog-tasks.mjs';

async function readPublic(url, signal) {
  const response = await fetch(url, { redirect: 'error', signal });
  if (!response.ok) throw Error('Unavailable project');
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 1024 * 1024) throw Error('Summary too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

async function loadPublic(entry) {
  const { repo, project } = entry;
  const signal = AbortSignal.timeout(7000);
  const meta = await readPublic('https://api.github.com/repos/' + repo, signal);
  if (!currentRepository(entry, meta)) return null;
  const feed = await readPublic(`https://raw.githubusercontent.com/${repo}/HEAD/.swarm/site-data.json`, signal);
  const row = feed.projects.find(p => p?.id === project);
  if (!row) return null;
  // The external manifest cannot authorize itself. Read the public board without upstream credentials.
  const logs = await publishedTasks(path => readPublic('https://api.github.com/repos/' + repo + path, signal));
  return { ...row, repo, repoId: meta.id, logs };
}

export async function buildCatalog(registry, local, load = loadPublic) {
  const entries = catalogEntries(registry);
  // GitHub's immutable public repository ID for the local Swarm ledger.
  const summaries = local.filter(s => s && (s.repo === undefined || s.repo === home))
    .map(row => ({ ...row, repoId: 1461940868 }));
  const external = entries.filter(e => e.repo !== home);
  // Keep failed or malformed projects visible. Never copy third-party ledger totals into local credit.
  const rows = await Promise.all(external.map(async entry => {
    try {
      const row = await load(entry);
      if (row?.id !== entry.project || typeof row.repo !== 'string' || row.repo.toLowerCase() !== entry.repo ||
          (entry.repoId && row.repoId !== entry.repoId) || row.available === false || !Array.isArray(row.tasks)) return null;
      const tasks = publicTasks(entry.project, row.tasks);
      return { repo: entry.repo, id: entry.project, tasks: row.logs instanceof Set ? markPublished(tasks, row.logs) : tasks,
        ...(Number.isSafeInteger(row.repoId) && row.repoId > 0 ? { repoId: row.repoId } : {}) };
    } catch { return null; }
  }));
  return catalogSnapshot(entries, summaries.concat(rows.filter(Boolean)));
}
