import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adoptionKit } from '../src/adopt-kit.mjs';
import { projectSummaries } from '../src/cli.mjs';
import { firstPreview } from '../src/first.mjs';
import { lintRepo } from '../src/lint.mjs';
import { loadProjects } from '../src/project.mjs';
import { openTasks } from '../src/worker.mjs';
import { liveProject, pieceTip } from '../site/cards.mjs';

test('the documented draft enters the queue only after activation and keeps its review target', t => {
  const guide = fs.readFileSync(new URL('../docs/ADOPTING.md', import.meta.url), 'utf8');
  const example = guide.match(/### Prepare a setup proposal[\s\S]*?```json\s+([\s\S]*?)```/);
  assert.ok(example, 'The adoption guide needs a complete JSON plan');
  const plan = JSON.parse(example[1]);
  const { repo, repositoryId, base, issue, reviewer, reviewHours } = plan;
  const kit = adoptionKit({
    repo, repositoryId, base, permission: 'ADMIN', checks: [{ name: 'npm', run: 'npm test' }],
    candidates: [{ issue, url: `https://github.com/${repo}/issues/${issue}`, status: 'draft' }],
  }, plan);

  // A maintainer inspects and applies the proposal. Never run code from the guide.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adoption-flow-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.swarm/projects/core/tasks'), { recursive: true });
  for (const [name, content] of Object.entries(kit.files)) fs.writeFileSync(path.join(root, name), content);
  const preview = () => firstPreview(openTasks(loadProjects(root), root, new Map())
    .map(row => ({ ...row, github: true, repo, base })));
  const now = Date.parse('2026-01-10T12:00:00Z');
  const board = (pulls = []) => liveProject(projectSummaries(root, [], { now: new Date(now) })[0],
    { now, pulls, forecast: () => null });
  assert.equal(preview().task, null);
  assert.equal(board().tasks.length, 0);

  const definition = '.swarm/projects/core/tasks/issue-' + issue + '.md';
  fs.writeFileSync(path.join(root, definition), kit.files[definition].replace(/^status: "draft"$/m, 'status: ready'));
  assert.deepEqual(lintRepo(root), []);
  const selected = preview();
  assert.equal(selected.task, 'core/issue-' + issue);
  assert.equal(selected.reviewer, reviewer);
  assert.equal(selected.reviewHours, reviewHours);
  assert.ok(pieceTip(board().tasks[0]).includes('@' + reviewer));

  const created = new Date(now - reviewHours * 3600000).toISOString();
  const pull = { ref: selected.task, n: 17, who: 'worker', created, url: 'https://github.com/' + repo + '/pull/17' };
  assert.match(pieceTip(board([pull]).tasks[0]), /Check pull request/);
  const merged = new Date(now).toISOString();
  assert.doesNotMatch(pieceTip(board([{ ...pull, merged, closed: merged }]).tasks[0]), /Check pull request/);
});
