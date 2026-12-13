import { proposalRepo } from './proposal-repo.mjs';
export function proposalRecord(issue) {
  if (!issue || issue.pull_request || !Number.isSafeInteger(issue.number) || issue.number < 1 || !['open','closed'].includes(issue.state)) return null;
  const body = String(issue.body || '');
  const match = /^<!-- swarm-project:v1 ([1-9]\d*) ([^\s]+) -->(?:\r?\n|$)/.exec(body);
  if (!match || body.indexOf('<!-- swarm-project:', 1) !== -1) return null;
  const id = Number(match[1]), repo = proposalRepo(match[2]);
  const url = 'https://github.com/serg1210/swarm/issues/' + issue.number;
  if (!Number.isSafeInteger(id) || repo !== match[2] || issue.title !== '[Project] ' + repo || issue.html_url !== url) return null;
  return {repo, id, number:issue.number, state:issue.state, url};
}
