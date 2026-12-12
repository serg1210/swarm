import { proposalRepo } from './proposal-repo.mjs';
export function proposalDraft({repo, id, goal}) {
  if (!repo || proposalRepo(repo) !== repo || !Number.isSafeInteger(id) || id < 1) return null;
  if (typeof goal !== 'string' || !goal.trim() || goal.length > 280 || /<!--|-->/.test(goal)) return null;
  const url = new URL('https://github.com/serg1210/swarm/issues/new');
  url.searchParams.set('title', '[Project] ' + repo);
  url.searchParams.set('body', '<!-- swarm-project:v1 ' + id + ' ' + repo + ' -->\n\nhttps://github.com/' + repo + '\n\n' + goal.trim());
  return url.href;
}
