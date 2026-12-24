import { starterCount, eligible } from './starter-count.mjs';
import { spreadStarters } from './starter-spread.mjs';
import { starterCandidates } from './starter-replenish.mjs';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { issueSource, presenceThread } from './import-issue.mjs';
import { parseFrontmatter } from './util.mjs';
import { previewCommand } from './first.mjs';
import { starterTasks } from './pilot.mjs';

export function planSupply(rows, issues, taken, target = 20) {
  const counts = starterCount(rows, target);
  return { ...counts, suggestions: spreadStarters((rows || []).filter(eligible), counts.count),
    candidates: starterCandidates(issues, taken, counts.shortage) };
}

async function list(board, endpoint) {
  const rows = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await board.api('GET', board.repoPath + '/' + endpoint + '?state=open&per_page=100&page=' + page);
    if (!Array.isArray(batch)) throw Error('Invalid response');
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
  throw Error('Incomplete board');
}

// Prefer branch-filtered reads for small stacks. With many open branches,
// try three shared pages before switching to branch filters on large repos.
async function closedForBranches(board, parents) {
  let budget = 23;
  async function scan(filter, limit) {
    const rows = new Map();
    for (let page = 1; page <= limit; page++) {
      if (--budget < 0) throw Error('Incomplete merged PR history');
      const endpoint = '/pulls?state=closed&per_page=100&sort=updated&direction=desc&page=' + page + filter;
      const batch = await board.api('GET', board.repoPath + endpoint);
      if (!Array.isArray(batch) || batch.length > 100) throw Error('Invalid closed PR page');
      for (const child of batch) {
        if (!Number.isSafeInteger(child?.number) || child.number < 1 || rows.has(child.number)) {
          throw Error('Unstable closed PR snapshot');
        }
        rows.set(child.number, child);
      }
      if (batch.length < 100) return [...rows.values()];
    }
    return null;
  }
  if (parents.size > 3) {
    const all = await scan('', 3);
    if (all) return all;
  }
  if (parents.size > budget) throw Error('Too many active branches');
  const result = [];
  for (const branch of parents.keys()) {
    const rows = await scan('&base=' + encodeURIComponent(branch), 10);
    if (!rows) throw Error('Incomplete merged PR history');
    result.push(...rows);
  }
  return result;
}

// A child PR can merge while its target branch is still under review (#364).
// Only inherit references from a merge contained in the open PR's exact head.
// Bound reads and defer planning if the complete snapshot cannot be checked.
async function mergedChildren(board, pulls) {
  const parents = new Map();
  for (const pr of pulls) {
    if (!pr?.head?.repo?.full_name) throw Error('Invalid PR snapshot');
    if (pr.head.repo.full_name.toLowerCase() !== board.repo.toLowerCase()) continue;
    if (!pr.head.ref || !/^[a-f0-9]{40}$/.test(pr.head.sha)) {
      throw Error('Invalid parent PR snapshot');
    }
    parents.set(pr.head.ref, pr);
  }
  if (!parents.size) return [];
  const children = [];
  let comparisons = 0;
  for (const child of await closedForBranches(board, parents)) {
    if (child.merged_at === null) continue;
    if (!child.base?.ref || !Number.isFinite(Date.parse(child.merged_at))) throw Error('Invalid merge metadata');
    const parent = parents.get(child.base.ref);
    if (!parent) continue;
    const merge = child.merge_commit_sha;
    if (!/^[a-f0-9]{40}$/.test(merge)) throw Error('Missing merge SHA');
    if (merge !== parent.head.sha) {
      if (++comparisons > 10) throw Error('Too many branch comparisons');
      const result = await board.api('GET', board.repoPath + '/compare/' + merge + '...' + parent.head.sha + '?per_page=1');
      if (['behind', 'diverged'].includes(result?.status)) continue;
      if (result?.status !== 'ahead' || result.merge_base_commit?.sha !== merge) throw Error('Unknown merge ancestry');
    }
    children.push(child);
  }
  return children;
}

// A title link, a standalone reference list or an explicit work directive
// reserves work. Narrative examples in the body do not. Carry a directive
// only across a list of links, never across intervening prose (#387).
function reserveLinkedWork(pr, repo, taken) {
  const links = /(^|[\s([<{:,])(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/|([\w.-]+\/[\w.-]+)?#)([1-9]\d*)\b(?:#issuecomment-\d+)?/gi;
  const directive = /\b(?:refs?|fix(?:es|ed)?|close[sd]?|resolve[sd]?|implement(?:s|ed)?|address(?:es|ed)?|source issue|task(?: for| from| log)?)(?:\s+issues?)?(?:\s*:)?\s*[(\[<]*$/i;
  function scan(text, title = false) {
    // Inspect the whole line so "#123 was an example" is not a list.
    const remainder = text.replace(links, '$1').replace(/\band\b/gi, '');
    const standalone = /^[\s,;.:()\[\]<>*&+-]*$/.test(remainder);
    let end = 0, linked = false;
    for (const match of text.matchAll(links)) {
      const [, separator, urlRepo, shortRepo, number] = match;
      const before = text.slice(end, match.index) + separator;
      linked = title || standalone || directive.test(before) || /^\s*also\s+$/i.test(before)
        || (linked && /^[\s,;)\]>]*(?:(?:and|&)\s+)?[(\[<]*$/i.test(before));
      if (linked && (urlRepo || shortRepo || repo).toLowerCase() === repo.toLowerCase()) taken.push(Number(number));
      end = match.index + match[0].length;
    }
  }
  scan(pr.title, true);
  for (const line of (pr.body ?? '').split(/\r?\n/)) scan(line);
}

export async function sourceIssues({ board, mirror }) {
  const [issues, pulls] = await Promise.all([list(board, 'issues'), list(board, 'pulls')]);
  const taken = board.repo.toLowerCase() === presenceThread.repo ? [presenceThread.number] : [];
  for (const project of mirror.projects) {
    for (const task of project.tasks) {
      const { meta } = parseFrontmatter(readFileSync(path.join(mirror.dir, task.file), 'utf8'));
      if (!Object.hasOwn(meta, 'sourceIssue')) continue;
      if (typeof meta.sourceIssue !== 'string') throw Error('Invalid task source');
      const source = issueSource(meta.sourceIssue);
      // A rename needs repository identity resolution before we can draft again.
      if (source.repo !== board.repo.toLowerCase()) throw Error('Unresolved task source');
      taken.push(source.number);
    }
  }
  for (const pr of [...pulls, ...await mergedChildren(board, pulls)]) {
    if (!Number.isSafeInteger(pr?.number) || pr.number < 1 || typeof pr.title !== 'string' ||
        (pr.body !== null && typeof pr.body !== 'string')) throw Error('Invalid PR snapshot');
    reserveLinkedWork(pr, board.repo, taken);
  }
  return { issues, taken };
}

export async function supply(entries, inspect) {
  const rows = [], unreachable = [], incomplete = [], boards = [];
  for (const repo of new Set(entries.map(e => e.repo))) {
    try {
      const { mirror, board, available } = await inspect(repo);
      const selected = entries.filter(e => e.repo === repo);
      for (const entry of selected) {
        if (!mirror.projects.some(p => p.id === entry.project)) unreachable.push(entry.key);
      }
      const starters = starterTasks(available.filter(r => selected.some(e => e.project === r.project.id)));
      for (const { ref } of starters) {
        rows.push({ repo, ref, state: 'open', size: 'S', claimable: true, preview: previewCommand(repo, ref) });
      }
      boards.push({ repo, board, mirror });
    } catch { unreachable.push(repo); }
  }
  const report = planSupply(rows, [], []);
  for (const ctx of boards) {
    const remaining = report.shortage - report.candidates.length;
    if (!remaining) break;
    try {
      const { issues, taken } = await sourceIssues(ctx);
      const ids = planSupply([], issues, taken, remaining).candidates;
      report.candidates.push(...ids.map(id => 'https://github.com/' + ctx.repo + '/issues/' + id));
    } catch { incomplete.push(ctx.repo); }
  }
  return { ...report, unreachable, incomplete };
}
