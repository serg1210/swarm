import { canonical, positiveId } from './proposal-repo.mjs';

export function proposalDraft(input) {
  const { repo, id, goal } = input || {};
  if (!canonical(repo) || !positiveId(id) || typeof goal !== 'string' ||
      /[\p{Cc}\u2028\u2029]|<!--|-->/u.test(goal) || !goal.trim() ||
      Array.from(goal.trim()).length > 280) return null;
  const url = new URL('https://github.com/serg1210/swarm/issues/new');
  url.searchParams.set('title', '[Project] ' + repo);
  url.searchParams.set('body', [
    '<!-- swarm-project:v1 ' + id + ' ' + repo + ' -->',
    'Repository: https://github.com/' + repo, '', 'What volunteers could help with', goal.trim(),
  ].join('\n'));
  return url.href;
}
