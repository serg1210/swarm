import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withActivity, mergeStats } from '../scripts/pages-activity.mjs';
import { accept, freshness, openPulls } from '../site/activity.mjs';
import { checkIns } from '../site/live.mjs';

const now = new Date().toISOString();
const user = { login: 'alex' };
const signal = { id: 12, user, body: 'Swarm active core codex testing', updated_at: now, created_at: now,
  issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120' };
const pr = { number: 7, state: 'open', head: { ref: 'feature' }, created_at: now, title: 'Example', user, body: 'Do not copy prose' };
const workflow = name => fs.readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8');

test('a public Pages sample drives the browser during API backoff', async () => {
  const ledger = { projects: [], recent: [], generatedAt: now };
  const built = await withActivity(ledger, async path => path.startsWith('/pulls?') ? [pr] : [signal]);
  const state = {};
  assert.ok(accept(state, JSON.parse(JSON.stringify(built)).activity));
  assert.equal(freshness(state).live, true);
  assert.equal(checkIns(state.comments.rows).length, 1);
  assert.equal(openPulls(state.pulls.rows)[0].number, 7);
  assert.equal(built.generatedAt, ledger.generatedAt);
  assert.doesNotMatch(JSON.stringify(built), /Do not copy prose/);
  assert.equal(ledger.activity, undefined);
});

test('server read errors are unknown, never zero, and leave independent data usable', async () => {
  const { activity } = await withActivity({}, async path => {
    if (path.startsWith('/pulls?')) throw Error('private diagnostic');
    return [signal];
  });
  assert.equal(activity.pulls, undefined);
  assert.equal(activity.comments.rows.length, 1);
  assert.doesNotMatch(JSON.stringify(activity), /private diagnostic/);
});

test('PR and review events only notify, trusted workflows fetch main independently', () => {
  const notify = workflow('swarm-review-event');
  assert.match(notify, /pull_request:\s+branches: \[main\]\s+types: \[opened, reopened, synchronize, edited, ready_for_review, converted_to_draft, closed\]/);
  assert.match(notify, /pull_request_review:/);
  assert.match(notify, /permissions: \{\}/);
  assert.doesNotMatch(notify, /checkout|github\.token|secrets\./);
  for (const name of ['swarm-review', 'pages']) {
    const job = workflow(name);
    assert.match(job, name === 'pages'
      ? /workflow_run:\s+(?:#[^\n]*\s+)*workflows: \[swarm-review-event, swarm-sync\]/
      : /workflow_run:\s+workflows: \[swarm-review-event\]/);
    assert.match(job, /ref: refs\/heads\/main\s+persist-credentials: false/);
    assert.doesNotMatch(job, /pull_request_target|download-artifact|github\.event\.workflow_run\.head/);
  }
  // Only runs that pass the job filter may take the deploy slot.
  assert.match(workflow('pages'), /jobs:\s+deploy:\s+(?:#[^\n]*\s+)*concurrency:\s+group: pages\s+cancel-in-progress: false/);
  assert.doesNotMatch(workflow('pages').split(/^jobs:/m)[0], /concurrency:/);
  assert.match(workflow('pages'), /github\.event\.repository\.private == false/);
  assert.match(workflow('pages'), /github\.event\.issue\.number == 120/);
  assert.match(workflow('pages'), /node scripts\/pages-activity\.mjs/);
});

test('a task stays unavailable until sync publishes its trusted log, including on page two', async () => {
  const { liveProject } = await import('../site/cards.mjs');
  const task = { ref: 'core/fix', title: 'Fix', state: 'open', size: 'S' };
  const local = { id: 'core', repo: 'serg1210/swarm', tasks: [task] };
  const external = { ...local, repo: 'org/other', tasks: [{ ...task, published: false }] };
  const ledger = { projects: [local, external] };
  const issue = { number: 101, title: '[swarm] core/fix: do not copy this text', author_association: 'OWNER' };
  const first = Array.from({ length: 100 }, (_, i) => ({ number: i + 1, title: 'unrelated' }));
  async function board(last) {
    const result = await withActivity(ledger, async path => {
      if (!path.startsWith('/issues?')) return [];
      if (!path.endsWith('&page=2')) return first;
      if (!last) throw Error('offline');
      return last;
    });
    assert.equal(local.tasks[0].published, undefined);
    assert.equal(result.projects[1].tasks[0].published, false);
    assert.doesNotMatch(JSON.stringify(result), /do not copy/);
    return liveProject(result.projects[0], { now: Date.now(), forecast: () => null });
  }
  for (const rows of [[], [{ ...issue, pull_request: {} }], [{ ...issue, author_association: 'NONE' }]]) {
    const p = await board(rows);
    assert.equal(p.open, 0);
    assert.equal(p.tasks[0].state, 'u');
  }
  assert.equal((await board([issue])).open, 1);
  assert.equal((await board([{ ...issue, author_association: 'NONE', user: { type: 'Bot', login: 'github-actions[bot]' } }])).open, 1);
  const failed = await board(null);
  assert.equal(failed.availabilityKnown, false);
  assert.equal(failed.open, 0);
});

test('repository merges include every page, but task merges count one matching main PR per task', async () => {
  const task = { ref: 'core/fix', state: 'done' };
  const projects = [{ id: 'core', tasks: [task] }, { repo: 'other/project', tasks: [{ ref: 'core/external' }] }];
  const merged = { ...pr, state: 'closed', base: { ref: 'main' }, merged_at: now, head: { ref: 'swarm/core/fix/1234abcd' } };
  const page = Array.from({ length: 100 }, (_, i) => ({ ...merged, number: i + 1, merged_at: null }));
  page[0] = { ...merged, number: 1, head: { ref: 'unrelated' } };
  page[1] = { ...merged, number: 2, base: { ref: 'dev' } };
  page[2] = { ...merged, number: 3, head: { ref: 'swarm/core/external/1234abcd' } };
  const earlier = new Date(Date.now() - 3600000).toISOString();
  const result = await mergeStats(async path => path.endsWith('&page=2')
    ? [{ ...merged, number: 101 }, { ...merged, number: 102, merged_at: earlier }] : page, projects);
  assert.equal(result.total, 5);
  assert.deepEqual(result.tasks, [{ ref: 'core/fix', n: 102, who: 'alex', merged: earlier }]);
  assert.doesNotMatch(JSON.stringify(result), /Do not copy prose/);
  const failed = await withActivity({ projects, merges: result }, async path => {
    if (path.endsWith('&page=2')) throw Error('offline');
    return path.startsWith('/pulls?state=closed') ? page : [];
  });
  assert.equal(failed.merges, undefined);
  assert.deepEqual(failed.activity.pulls.rows, []);
});
