// Read-only access to PRs, plus permission to publish one status on the actual PR head.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { decide, policyFor, receiptFor } from './review-policy.mjs';

const context = 'swarm-review';
const shaPattern = /^[0-9a-f]{40}$/;
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const project = id => json(new URL('../.swarm/projects/' + id + '/project.json', import.meta.url));

async function api(route, body) {
  const url = 'https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + '/' + route;
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN, Accept: 'application/vnd.github+json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error('GitHub API returned ' + res.status);
  return res.json();
}

async function list(request, route) {
  const out = [];
  for (let page = 1; page <= 100; page++) {
    const rows = await request(route + (route.includes('?') ? '&' : '?') + 'per_page=100&page=' + page);
    if (!Array.isArray(rows)) throw new Error('Incomplete API response');
    out.push(...rows);
    if (rows.length < 100) return out;
  }
  throw new Error('Review input exceeds pagination limit');
}

// Refresh on installation, on policy changes, and for fork review events without a linked PR.
// A notification can select PR numbers only. Re-read all decisions from GitHub.
export async function targets(event, request) {
  if (event.issue) return event.issue.pull_request ? [event.issue.number] : [];
  if (event.pull_request) return [event.pull_request.number];
  const run = event.workflow_run;
  if (run?.pull_requests?.length) return run.pull_requests.map(p => p.number);
  const open = await list(request, 'pulls?state=open&base=main');
  // A fork's run lists no PRs, and a fork can rename its run's event. Refresh only the PR at
  // that head, so fork runs cannot make every run re-check every PR and use up the API quota.
  // Dispatch and pushes to main arrive as their own events, not as workflow_run.
  if (run) return shaPattern.test(run.head_sha) ? open.filter(p => p.head?.sha === run.head_sha).map(p => p.number) : [];
  return open.map(p => p.number);
}

async function readReceipt(pr, files, request) {
  const receipts = files.filter(f => [f.filename, f.previous_filename].some(p => p?.startsWith('.swarm/receipts/')));
  const submission = pr.title.startsWith('[swarm] ');
  if (!receipts.length && !submission) return null;
  if (!submission || pr.commits !== 2 || receipts.length !== 1 || !shaPattern.test(receipts[0].sha)) {
    throw new Error('Expected a verified Swarm submission');
  }
  const commit = await request('commits/' + pr.head.sha);
  const blob = await request('git/blobs/' + receipts[0].sha);
  return receiptFor(pr.head.sha, commit, blob);
}

async function evaluate(pr, request) {
  const path = 'pulls/' + pr.number;
  const files = await list(request, path + '/files');
  if (files.length !== pr.changed_files) throw new Error('Incomplete changed-file list');
  const policy = policyFor(files, { core: project('core'), gtm: project('gtm') });
  const receipt = await readReceipt(pr, files, request);
  const reviews = await list(request, path + '/reviews');
  const comments = await list(request, 'issues/' + pr.number + '/comments');
  const owner = pr.base.repo.owner.id;
  if (!Number.isSafeInteger(owner) || !Number.isSafeInteger(pr.user?.id)) throw new Error('Missing account ID');
  const trusted = new Set();
  const seen = new Set();
  for (const { user, author_association: role } of [...comments, ...reviews]) {
    if (user?.type !== 'User' || user.id === owner || user.id === pr.user.id || seen.has(user.id) ||
        !['MEMBER', 'COLLABORATOR'].includes(role)) continue;
    seen.add(user.id);
    const member = await request('collaborators/' + encodeURIComponent(user.login) + '/permission');
    if (member.user?.id === user.id && ['admin', 'maintain', 'write'].includes(member.permission)) trusted.add(user.id);
  }
  return decide({ pr, owner, policy, receipt, reviews, comments, trusted });
}

export async function publish(number, request = api) {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid PR number');
  const path = 'pulls/' + number;
  const pr = await request(path);
  if (pr.state !== 'open' || pr.base.ref !== 'main') return;
  if (pr.number !== number || !shaPattern.test(pr.head.sha)) throw new Error('Invalid PR');
  const write = ({ state, description }) => request('statuses/' + pr.head.sha, {
    state, context, description: '#' + number + ' ' + description,
    target_url: pr.base.repo.html_url + '/actions/runs/' + process.env.GITHUB_RUN_ID,
  });
  try {
    const result = await evaluate(pr, request);
    const latest = await request(path);
    if (latest.state !== 'open' || latest.base.ref !== 'main' || latest.head.sha !== pr.head.sha) return;
    if (latest.base.sha !== pr.base.sha || latest.title !== pr.title) throw new Error('PR changed during review');
    await write(result);
    const line = 'PR #' + number + ' at ' + pr.head.sha + ' — ' + result.description;
    console.log(line);
    if (request === api && process.env.GITHUB_STEP_SUMMARY) {
      const hint = result.state === 'pending' ? '\n\nThe owner can comment `Swarm approve ' + pr.head.sha +
        '`. Additional approvals require a different trusted account or, on the owner\'s own change where the project allows it, an agent review recorded as `Swarm agent approve ' + pr.head.sha + '`. See [review policy](' + pr.base.repo.html_url +
        '/blob/main/docs/REVIEW.md).' : '';
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + hint + '\n');
    }
    return result;
  } catch (error) {
    await write({ state: 'error', description: 'Could not verify review evidence' });
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'targets') {
    const numbers = await targets(json(process.env.GITHUB_EVENT_PATH), api);
    if (!numbers.every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('Invalid target');
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'numbers=' + JSON.stringify(numbers) + '\n');
  } else {
    await publish(Number(process.argv[2]));
  }
}
