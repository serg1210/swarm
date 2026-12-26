import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, run, sha256 } from './util.mjs';
import { loadProject } from './project.mjs';

// A comment's "Copy link" ends in a #fragment, which is allowed and ignored.
const sourcePattern = /^https:\/\/github\.com\/([a-z\d][a-z\d-]{0,38})\/([\w.-]{1,100})\/issues\/([1-9]\d*)\/?(?:#\S*)?$/i;
const validId = /^[a-z0-9][a-z0-9-]*$/;

// Swarm's own standing check-in thread is infrastructure, even after a rename of its title.
export const presenceThread = Object.freeze({ repo: 'serg1210/swarm', number: 120 });

export function issueSource(url) {
  const m = sourcePattern.exec(url);
  if (!m || /^\.{1,2}$/.test(m[2]) || !Number.isSafeInteger(Number(m[3]))) {
    throw new Error('Use a GitHub issue URL such as https://github.com/owner/repo/issues/123');
  }
  const repo = (m[1] + '/' + m[2]).toLowerCase();
  const number = Number(m[3]);
  return { repo, number, url: 'https://github.com/' + repo + '/issues/' + number,
    id: 'issue-' + number + '-' + sha256(repo).slice(0, 12) };
}

async function lookup(source) {
  // Request one item. Keep only metadata, never the body or its commands.
  const result = await run('gh', ['api', '--hostname', 'github.com', '--method', 'GET',
    'repos/' + source.repo + '/issues/' + source.number, '--jq',
    '{title, state, html_url, isPR: has("pull_request")}'], { timeoutMs: 15000 });
  if (result.code !== 0) throw new Error('Cannot read this issue. Check the URL and gh auth status.');
  return JSON.parse(result.stdout);
}

export function importDraft(source, issue) {
  if (issue?.isPR !== false || issue.state !== 'open' || issue.html_url?.toLowerCase() !== source.url) {
    throw new Error('Expected an open issue at the requested URL. Pull requests and redirects are unsupported.');
  }
  const title = typeof issue.title === 'string' ? issue.title.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!title || /^\[swarm\]/i.test(title)) throw new Error('Choose a titled issue outside the Swarm task log.');
  return ['---', 'title: ' + JSON.stringify(title), 'status: draft', 'size: S', 'paths: []',
    'sourceIssue: ' + JSON.stringify(source.url), '---', '', 'Source issue ' + source.url, '',
    '## Goal', 'Describe the user-visible outcome in your own words.', '',
    '## Acceptance', '- Replace this line with concrete acceptance criteria.', ''].join('\n');
}

// Refuse symlinks on the path to the destination, including a linked .swarm directory.
function taskDir(root, project) {
  if (!validId.test(project)) throw new Error('Expected a lowercase project id.');
  let dir = root;
  for (const segment of ['.swarm', 'projects', project, 'tasks']) {
    dir = path.join(dir, segment);
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error('Use an existing project with a real tasks directory.');
    }
  }
  return dir;
}

export async function importIssue({ root, project, url, save = false }) {
  const source = issueSource(url);
  const dir = taskDir(root, project);
  const dest = path.join(dir, source.id + '.md');
  const existing = loadProject(root, project);
  const duplicate = existing.tasks.some(t => {
    if (t.id === source.id) return true;
    const { meta } = parseFrontmatter(fs.readFileSync(path.join(root, t.file), 'utf8'));
    return typeof meta.sourceIssue === 'string' && meta.sourceIssue.toLowerCase() === source.url;
  });
  if (fs.existsSync(dest) || duplicate) {
    throw new Error('This issue already has a task in the project. Review the existing file.');
  }
  const draft = importDraft(source, await lookup(source));
  if (save) fs.writeFileSync(dest, draft, { flag: 'wx' });
  return { draft, file: path.relative(root, dest) };
}
