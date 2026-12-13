import { canonical, positiveId } from './proposal-repo.mjs';

// Only retain the fields needed to follow a proposal. Publication does not confer approval.
export function proposalRecord(issue) {
  const { number, state, title, body, html_url: url } = issue || {};
  if (issue?.pull_request || !positiveId(number) || !['open', 'closed'].includes(state) ||
      url !== 'https://github.com/serg1210/swarm/issues/' + number || typeof body !== 'string') return null;
  const marker = /^<!-- swarm-project:v1 ([1-9]\d*) ([^\s]+) -->(?:\r?\n|$)/.exec(body);
  if (!marker || /<!--\s*swarm-project:/i.test(body.slice(marker[0].length))) return null;
  const id = Number(marker[1]), repo = marker[2];
  if (!positiveId(id) || !canonical(repo) || title !== '[Project] ' + repo) return null;
  return { repo, id, number, state, url };
}
