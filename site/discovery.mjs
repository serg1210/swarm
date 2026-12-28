// Public suggestions are separate from the reviewed registry and never create worker tasks.
import { proposalRepo, positiveId } from './proposal-repo.mjs';
import { eligibility } from './proposal-eligibility.mjs';
import { proposalRecord } from './proposal-record.mjs';

const text = (v, n = 200) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
const ownerName = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
export function githubOwner(input) {
  if (typeof input !== 'string') return null;
  // A name without a slash cannot be a repository, so it is read as an owner.
  const owner = /^(?:(?:https:\/\/)?github\.com\/(?:orgs\/)?)?([^/]+)\/?$/i.exec(input.trim())?.[1];
  return owner && ownerName.test(owner) ? owner.toLowerCase() : null;
}

export async function repositories(owner, read) {
  if (typeof owner !== 'string' || !ownerName.test(owner)) return [];
  const result = await read('search/repositories?q=' + encodeURIComponent('user:' + owner + ' archived:false fork:false') +
    '&sort=stars&order=desc&per_page=30');
  if (!Array.isArray(result?.items)) throw Error('Organization unavailable');
  const rows = new Map();
  for (const r of result.items) {
    const repo = proposalRepo(r?.full_name);
    if (!repo?.startsWith(owner.toLowerCase() + '/') || r.fork || r.private !== false || r.archived !== false ||
        r.disabled || !positiveId(r.id) || r.full_name.toLowerCase() !== repo) continue;
    rows.set(repo, { repo, name: r.full_name, id: r.id, summary: text(r.description, 120) });
  }
  const match = owner.toLowerCase() + '/' + owner.toLowerCase();
  return [...rows.values()].sort((a, b) => Number(b.repo === match) - Number(a.repo === match));
}

export function suggestions(issues, approved = []) {
  const found = new Map();
  for (const issue of issues) {
    const p = proposalRecord(issue);
    if (p?.state !== 'open' || approved.some(a => a.repo?.toLowerCase() === p.repo && a.repoId === p.id)) continue;
    const key = p.repo + '#' + p.id;
    if (!found.has(key) || found.get(key).number > p.number) found.set(key, p);
  }
  return [...found.values()].sort((a, b) => b.number - a.number);
}

function milestones(rows) {
  if (!Array.isArray(rows)) return null;
  return rows.filter(m => m?.state === 'open' && positiveId(m.number) && text(m.title)).map(m => {
    const counts = [m.open_issues, m.closed_issues].every(n => Number.isSafeInteger(n) && n >= 0);
    return { number: m.number, title: text(m.title, 100), description: text(m.description),
      open: counts ? m.open_issues : null, closed: counts ? m.closed_issues : null };
  });
}

// A linked pull request may be open even though the original issue has no assignee.
function references(pulls, repo) {
  const linked = new Set();
  for (const p of pulls) {
    if (p?.state !== 'open' || !positiveId(p.number)) continue;
    const content = text(p.title) + '\n' + String(p.body || '');
    const pattern = /(?:^|[^\w/.-])(?:([\w.-]+\/[\w.-]+))?#(\d+)\b|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\b/gi;
    for (const match of content.matchAll(pattern)) {
      if ((match[1] || match[3] || repo).toLowerCase() === repo) linked.add(Number(match[2] || match[4]));
    }
  }
  return linked;
}

export function opportunities(repo, issues, pulls, focus) {
  if (!repo || proposalRepo(repo) !== repo || !Array.isArray(issues) || !Array.isArray(pulls)) return null;
  const linked = references(pulls, repo);
  const candidates = new Map();
  for (const i of issues) {
    if (i?.state !== 'open' || !positiveId(i.number) || i.pull_request || i.locked !== false ||
        !Array.isArray(i.assignees) || i.assignees.length || i.assignee || linked.has(i.number) || !text(i.title) ||
        typeof i.html_url !== 'string' || i.html_url.toLowerCase() !== 'https://github.com/' + repo + '/issues/' + i.number) continue;
    // Labels such as good-first-issue and help_wanted are read as words.
    const labels = (Array.isArray(i.labels) ? i.labels : []).map(l => text(l?.name || l, 80).toLowerCase().replace(/[\s_-]+/g, ' ').trim());
    if (labels.some(l => /\b(duplicate|invalid|wontfix|won't fix|blocked|in progress|claimed|assigned|in review|do not work|stale)\b/.test(l))) continue;
    const starter = labels.some(l => /good first|beginner|first timers|easy task/.test(l));
    const help = labels.some(l => /help wanted|up for grabs/.test(l));
    const bug = labels.some(l => /\b(bug|crash|regression)\b/.test(l));
    const docs = labels.some(l => /documentation|^docs$/.test(l));
    const milestone = i.milestone?.state === 'open' ? text(i.milestone.title, 100) : '';
    const score = (starter ? 10 : help ? 7 : 0) + (milestone && i.milestone.number === focus ? 8 : 0) + (docs || bug ? 2 : 0);
    const action = bug ? 'Reproduce the report. Record the version, steps, expected result and actual result.'
      : docs ? 'Follow the instructions in a clean checkout. Identify the first confusing step and propose a correction.'
      : 'Read the discussion, agree on a small change with the maintainer and describe how to test it.';
    if (!candidates.has(i.number)) candidates.set(i.number, { number: i.number, title: text(i.title), milestone, score, action,
      reason: starter ? 'Good first issue' : help ? 'Help wanted' : docs ? 'Documentation' : bug ? 'Bug report' : 'Open issue' });
  }
  return [...candidates.values()].sort((a,b) => b.score - a.score).slice(0, 3);
}

// A partial read is distinct from a project with no open issues or milestones.
export async function inspectProject(meta, read) {
  const repo = proposalRepo(meta?.full_name);
  if (!repo || eligibility(repo, { status: 200, data: meta }) !== 'eligible') throw Error('Project unavailable');
  const path = 'repos/' + repo;
  const load = async suffix => { try { return await read(path + suffix); } catch { return null; } };
  const issuePath = '/issues?state=open&assignee=none&sort=updated&direction=desc&per_page=100';
  const [goals, recent, pulls, community] = await Promise.all([
    load('/milestones?state=open&sort=due_on&direction=asc&per_page=30').then(milestones),
    meta.has_issues === false ? null : load(issuePath),
    meta.has_issues === false ? null : load('/pulls?state=open&sort=updated&direction=desc&per_page=100'),
    load('/community/profile'),
  ]);
  const focus = goals?.find(m => /^next release$/i.test(m.title)) || goals?.find(m => m.open !== 0) || goals?.[0];
  if (focus) goals.unshift(...goals.splice(goals.indexOf(focus), 1));
  const targeted = focus && Array.isArray(recent) && recent.length === 100
    ? await load(issuePath + '&milestone=' + focus.number) : [];
  const issues = Array.isArray(recent) ? [...(Array.isArray(targeted) ? targeted : []), ...recent] : null;
  const guide = community?.files?.contributing?.html_url;
  const prefix = 'https://github.com/' + repo + '/blob/';
  const guideUrl = typeof guide === 'string' && guide.toLowerCase().startsWith(prefix) &&
    !/[\\?#]|(?:^|\/)\.{1,2}\//.test(guide) ? guide : null;
  return { repo, name: meta.full_name, summary: text(meta.description, 320), language: text(meta.language, 40),
    branch: text(meta.default_branch, 100), guideUrl, goals: goals?.slice(0, 3) ?? null, hasIssues: meta.has_issues !== false,
    opportunities: opportunities(repo, issues, pulls, focus?.number) };
}
