export const TITLE = /^\[swarm\] ([a-z0-9-]+)\/([a-z0-9-]+)/;
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/** Was this issue or comment written by someone with push access, or by the repository's own Actions bot? */
export const isTrusted = (n) => TRUSTED.has(n.author_association) || (n.user?.type === 'Bot' && n.user.login === 'github-actions[bot]');

export const openIssues = '/issues?state=open&per_page=100&sort=created&direction=asc';

export function taskLogRef(row) {
  if (row.pull_request || !isTrusted(row)) return null;
  const match = TITLE.exec(row.title);
  return match ? match[1] + '/' + match[2] : null;
}

// Availability must include late claims, issues and PRs. Never offer work on a partial read.
export async function readPages(path, get) {
  const result = [], seen = new Set();
  for (let page = 1; page <= 100; page++) {
    const batch = await get(page === 1 ? path : path + '&page=' + page);
    if (!Array.isArray(batch) || batch.length > 100) break;
    for (const row of batch) {
      const key = row?.number ?? row?.id;
      if (!Number.isSafeInteger(key) || key < 1 || seen.has(key)) {
        throw Error('GitHub returned an incomplete or unstable board. Retry before choosing a task.');
      }
      seen.add(key);
      result.push(row);
    }
    if (batch.length < 100) return result;
  }
  throw Error('Incomplete GitHub board. Retry before choosing a task.');
}

// Keep only references. No issue prose, names, or URLs are published in the task index.
export async function publishedTasks(get) {
  const rows = await readPages(openIssues, get);
  return new Set(rows.map(taskLogRef).filter(Boolean));
}

export function markPublished(tasks, logs) {
  return tasks.map(task => task.state === 'open' ? { ...task, published: logs?.has(task.ref) ?? null } : task);
}
