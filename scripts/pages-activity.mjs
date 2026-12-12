// Only main builds the public Pages feed. No secrets or full API responses enter the artifact.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { feeds, readActivity } from '../site/activity.mjs';

async function get(path) {
  const response = await fetch('https://api.github.com/repos/serg1210/swarm' + path, {
    redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + process.env.GH_TOKEN },
  });
  if (!response.ok) throw Error('GitHub returned ' + response.status);
  return response.json();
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
  return { ...ledger, activity };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.GH_TOKEN || process.env.GITHUB_REPOSITORY !== 'serg1210/swarm' ||
      process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Expected the upstream Pages job on main');
  const file = new URL('../site/data.json', import.meta.url);
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify(await withActivity(ledger)));
}
