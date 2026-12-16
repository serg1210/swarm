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
  for (const pr of pulls) {
    if (!Number.isSafeInteger(pr?.number) || pr.number < 1 || typeof pr.title !== 'string' ||
        (pr.body !== null && typeof pr.body !== 'string')) throw Error('Invalid PR snapshot');
    for (const m of (pr.title + ' ' + (pr.body ?? '')).matchAll(/(?:#|\/issues\/)(\d+)\b/g)) taken.push(Number(m[1]));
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
