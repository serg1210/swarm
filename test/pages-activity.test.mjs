import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withActivity } from '../scripts/pages-activity.mjs';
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
    assert.match(job, /workflow_run:\s+workflows: \[swarm-review-event\]/);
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
