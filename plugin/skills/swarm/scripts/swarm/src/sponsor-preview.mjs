// GitHub discovery only. Never check out the target, evaluate its code or select it for work.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SWARM_HOME } from './util.mjs';
import { createIdentity, signDoc, verifyDoc } from './identity.mjs';
import { consent, isPolicyPath, sponsorProject, tasksFromIssues, validateRepo } from './sponsor.mjs';

const metadataQuery = `query Target($owner:String!, $name:String!) {
  repository(owner:$owner,name:$name) {
    databaseId nameWithOwner visibility isArchived isDisabled viewerPermission
    defaultBranchRef { name target { ... on Commit { oid tree { oid } } } }
    repositoryTopics(first:100) { nodes { topic { name } } pageInfo { hasNextPage } }
  }
}`;
const issuesQuery = `query Candidates($owner:String!, $name:String!, $after:String) {
  repository(owner:$owner,name:$name) {
    databaseId nameWithOwner visibility isArchived isDisabled
    issues(first:50, states:OPEN, after:$after, orderBy:{field:CREATED_AT,direction:DESC}) {
      nodes {
        number title url state author { login }
        labels(first:100) { nodes { name } }
        assignees(first:1) { nodes { login } }
        linkedPullRequests:closedByPullRequestsReferences(first:1,includeClosedPrs:false) { nodes { number } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

async function github(args) {
  try {
    const { stdout } = await promisify(execFile)('gh', ['api', '--hostname', 'github.com', ...args], {
      timeout: 30000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    });
    return JSON.parse(stdout);
  } catch {
    throw new Error('Could not read GitHub data. Check gh authentication, access and rate limits.');
  }
}

const isOid = (s) => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s);
async function repository(api, repo, query, cursor) {
  const [owner, name] = repo.split('/');
  const args = ['graphql', '-f', 'query=' + query, '-f', 'owner=' + owner, '-f', 'name=' + name];
  if (cursor) args.push('-f', 'after=' + cursor);
  const response = await api(args);
  const r = response?.data?.repository;
  if (response?.errors?.length || !Number.isSafeInteger(r?.databaseId) || r.databaseId < 1 ||
      r.nameWithOwner?.toLowerCase() !== repo.toLowerCase() || r.visibility !== 'PUBLIC' ||
      r.isArchived !== false || r.isDisabled !== false) {
    throw new Error('Expected an active public repository at the requested owner/name. Check for a transfer or rename.');
  }
  return r;
}

async function target(api, repo) {
  const r = await repository(api, repo, metadataQuery);
  const ref = r.defaultBranchRef;
  const topics = r.repositoryTopics?.nodes?.map((n) => n?.topic?.name);
  if (!ref?.name || !isOid(ref.target?.oid) || !isOid(ref.target.tree?.oid) ||
      !topics || r.repositoryTopics.pageInfo?.hasNextPage !== false) {
    throw new Error('Missing default branch or incomplete policy data.');
  }
  const policy = consent({}, { topics });
  if (!policy.ok) throw new Error('No consent: ' + policy.reason);
  return {
    repositoryId: r.databaseId, repo: r.nameWithOwner, branch: ref.name, base: ref.target.oid,
    tree: ref.target.tree.oid, topics: topics.sort(), permission: r.viewerPermission ?? null,
  };
}

async function readFiles(api, { repo, tree }) {
  const get = (endpoint) => api(['--method', 'GET', 'repos/' + repo + '/git/' + endpoint]);
  const listing = await get('trees/' + tree + '?recursive=1');
  if (listing?.sha !== tree || listing.truncated !== false || !Array.isArray(listing.tree)) {
    throw new Error('Incomplete repository tree. Cannot check contribution policies.');
  }
  const files = Object.create(null);
  const blobs = [];
  for (const entry of listing.tree) {
    const name = entry?.path;
    if (typeof name !== 'string' || !name) throw new Error('Invalid repository tree.');
    if (name === '.swarm-optout') throw new Error('No consent: Found .swarm-optout.');
    if (/^\.swarm\/projects\/[^/]+\/project\.json$/.test(name)) {
      throw new Error('This repository already provides Swarm tasks. Use swarm tasks --repo ' + repo + '.');
    }
    if (entry.type === 'tree') continue;
    const needed = isPolicyPath(name) || name === 'package.json';
    if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode)) {
      if (needed || ['.github', 'docs', '.swarm'].includes(name)) throw new Error('Cannot inspect a linked policy or manifest.');
      continue;
    }
    files[name] = ''; // Most checks need only file names.
    if (needed) blobs.push(entry);
  }
  if (blobs.length > 32) throw new Error('Too many policy files to inspect safely.');
  const evidence = [];
  for (const { path: name, sha, size } of blobs) {
    if (!isOid(sha) || !Number.isInteger(size) || size < 0 || size > 512 * 1024 || /[\p{Cc}\p{Bidi_Control}]/u.test(name)) {
      throw new Error('Invalid or oversized policy file or manifest.');
    }
    const blob = await get('blobs/' + sha);
    if (blob?.sha !== sha || blob.encoding !== 'base64' || typeof blob.content !== 'string' || blob.truncated) {
      throw new Error('Could not read a policy file or manifest.');
    }
    const bytes = Buffer.from(blob.content, 'base64');
    if (bytes.length !== size || bytes.includes(0)) throw new Error('Incomplete or binary policy file or manifest.');
    files[name] = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (isPolicyPath(name)) evidence.push({ path: name, sha });
  }
  return { files, evidence };
}

async function candidates(api, snapshot) {
  const issues = [];
  const authors = new Map();
  const excluded = { assigned: 0, linked: 0, incomplete: 0, other: 0 };
  let cursor;
  // Bound work on large trackers. Report partial coverage explicitly.
  for (let page = 0; page < 10; page++) {
    const r = await repository(api, snapshot.repo, issuesQuery, cursor);
    const { nodes, pageInfo } = r.issues || {};
    if (r.databaseId !== snapshot.repositoryId || !Array.isArray(nodes) || typeof pageInfo?.hasNextPage !== 'boolean') {
      throw new Error('Repository changed or issue lookup was incomplete.');
    }
    for (const item of nodes) {
      const issue = {
        number: item?.number, html_url: item?.url, title: item?.title, state: item?.state === 'OPEN' ? 'open' : 'closed',
        assignees: item?.assignees?.nodes, labels: item?.labels?.nodes, linkedPullRequests: item?.linkedPullRequests?.nodes,
      };
      if (![issue.assignees, issue.labels, issue.linkedPullRequests].every(Array.isArray)) excluded.incomplete++;
      else if (issue.assignees.length) excluded.assigned++;
      else if (issue.linkedPullRequests.length) excluded.linked++;
      else if (!tasksFromIssues([issue], { repo: snapshot.repo }).length) excluded.other++;
      issues.push(issue);
      authors.set(issue.number, item?.author?.login ?? null);
    }
    if (!pageInfo.hasNextPage) return { issues, authors, excluded, more: false };
    if (tasksFromIssues(issues, { repo: snapshot.repo }).length === 20) break;
    if (!pageInfo.endCursor || pageInfo.endCursor === cursor) throw new Error('Invalid GitHub pagination.');
    cursor = pageInfo.endCursor;
  }
  return { issues, authors, excluded, more: true };
}

function saveLocal(home, snapshot, identity) {
  const directory = path.join(home, 'sponsored', String(snapshot.repositoryId));
  const file = path.join(directory, 'project.json');
  const signed = signDoc(snapshot, identity);
  if (!verifyDoc(signed).ok) throw new Error('Invalid local signing identity.');
  if (fs.existsSync(file)) {
    const old = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!verifyDoc(old).ok || old.signer.id !== identity.id || old.repositoryId !== snapshot.repositoryId ||
        old.repo !== snapshot.repo || old.localOnly !== true) throw new Error('Refusing to replace a different or invalid snapshot.');
  }
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const tmp = path.join(directory, randomUUID() + '.tmp');
  try {
    fs.writeFileSync(tmp, JSON.stringify(signed, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return file;
}

export async function previewSponsor(repo, { dryRun = true, api = github, home = SWARM_HOME, identity = createIdentity } = {}) {
  validateRepo(repo);
  if (typeof dryRun !== 'boolean') throw new Error('dry_run must be a boolean.');
  const initial = await target(api, repo);
  const { files, evidence } = await readFiles(api, initial);
  const project = sponsorProject({ repo: initial.repo, files, issues: [], topics: initial.topics });
  const { issues, authors, excluded, more } = await candidates(api, initial);
  project.tasks = tasksFromIssues(issues, { repo: initial.repo });
  const snapshot = {
    ...initial, project, observedAt: new Date().toISOString(), localOnly: true, approvedPaths: [],
    policy: { evidence, reason: consent(files, initial).reason },
    issueAuthors: Object.fromEntries(project.tasks.map((task) => [task.issue, authors.get(task.issue)])),
    scanned: issues.length, excluded, more,
  };
  if (dryRun) return { ...snapshot, saved: null };
  if (JSON.stringify(initial) !== JSON.stringify(await target(api, repo))) {
    throw new Error('Repository changed during discovery. Run the preview again.');
  }
  return { ...snapshot, saved: saveLocal(home, snapshot, identity()) };
}
