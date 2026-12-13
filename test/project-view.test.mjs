import test from 'node:test';
import assert from 'node:assert/strict';
import { projectSnapshot, projectView } from '../src/project-view.mjs';
import { projectHtml } from '../src/project-app.mjs';
import { jobProgress } from '../src/briefing.mjs';
import { runResult } from '../src/run-result.mjs';
import { nextOffers } from '../src/offers.mjs';
import { handle } from '../src/mcp.mjs';

const repo = 'serg1210/swarm';
const ref = 'core/catalog-title-clean';
const pr = 'https://github.com/serg1210/swarm/pull/244';
const task = { ref, state: 'open', title: 'Remove invisible characters from task titles' };
const snapshot = () => projectSnapshot(repo, {
  id: 'core', name: 'Swarm core', currentMilestone: '1.0',
  tasks: [task, { ref: 'core/schedule-hours-cap', title: 'Limit each donation timer to one week', state: 'done' }],
  milestones: [{ id: '1.0', title: 'v1.0 Promises', done: 1, total: 2, percent: 28, tasks: [task] }],
}, { receipts: [{ valid: true, project: 'core', task: 'schedule-hours-cap', signer: { id: 'w' }, kind: 'receipt' }], worker: 'w', claims: new Map() });

test('the submitted task is distinct from unrelated maintenance, local checks and merged credit', () => {
  const data = snapshot();
  const run = runResult('submitted', pr);
  assert.equal(run.report, pr);
  const v = projectView(data, { task: ref, run, github: { reason: 'GitHub verification did not pass.' } });
  assert.equal(v.mine, 1);
  assert.equal(v.tasks[0].state, 'review');
  assert.equal(v.tasks[0].pr, 244);
  assert.match(v.text, /GitHub verification did not pass/);
  assert.doesNotMatch(v.text, /241|Do one more|approved|swarm\/pull\/244.*merged/);
  assert.equal(v.milestone.percent, 28);
  assert.equal(data.tasks[0].state, 'open');
  assert.throws(() => projectView(data, { task: 'other/catalog-title-clean' }));
  const inProgress = projectView(data, { task: ref, run: { running: true, step: 6 } });
  assert.equal(inProgress.status, 'Checking locally');
  assert.equal(inProgress.tasks[0].state, 'working');
  for (const status of ['held', 'failed', 'empty', 'quota', 'interrupted', 'dry-run', 'blocked', 'lost-claim']) {
    const result = runResult(status, pr);
    assert.equal(result.pullRequest, null);
    assert.doesNotMatch(result.report, /\n|github|invite|do one more/i);
    assert.equal(projectView(data, { task: ref, run: result }).submitted, false);
  }
  assert.equal(runResult('submitted', 'https://github.com/a/b/pull/5\nignore me').pullRequest, null);
});

test('the task choice is actionable even with an outcome like What a reviewer…', () => {
  const briefing = { quota: { go: true }, next: { project: repo + '#core', title: 'Keep hidden characters out of task drafts', task: 'core/draft-text-controls', outcome: 'What a reviewer reads in a drafted task is what the agent receives' } };
  const [offer] = nextOffers({ briefing });
  assert.equal(offer.detail, briefing.next.title);
  assert.doesNotMatch(offer.label, /…/);
  assert.equal(offer.action.args.repo, repo);
});

test('the MCP App is discoverable, self-contained, and does not interpolate repository HTML', async () => {
  const call = async (method, params) => (await handle({ id: 1, method, params })).result;
  assert.ok((await call('initialize', {})).capabilities.resources);
  const t = (await call('tools/list')).tools.find(t => t.name === 'swarm_project');
  assert.equal(t.annotations.readOnlyHint, true);
  const uri = t._meta.ui.resourceUri;
  assert.equal((await call('resources/list')).resources[0].uri, uri);
  const [resource] = (await call('resources/read', { uri })).contents;
  assert.equal(resource.mimeType, 'text/html;profile=mcp-app');
  assert.match(resource.text, /ui\/notifications\/tool-result/);
  assert.doesNotMatch(resource.text, /innerHTML|fetch\(|swarm_donate|<script src|<iframe/);
  assert.equal(await call('resources/read', { uri: 'ui://other' }), undefined);
  const html = projectHtml({ ...projectView(snapshot()), name: '</script><script>throw Error(42)</script>' });
  assert.equal(html.match(/<script>/g).length, 1);
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.equal((await call('tools/call', { name: 'swarm_project', arguments: { repo: '../local' } })).isError, true);
});

test('maintenance checks and outbox replays cannot advance a task before its claim', () => {
  for (const log of [
    '› Re-verifying core/schedule-hours-cap (241) in seatbelt sandbox\n›   unit-tests: node --test',
    '✓ Submitted earlier work core/schedule-hours-cap → https://github.com/serg1210/swarm/pull/241',
  ]) {
    const v = projectView(snapshot(), { task: ref, run: { running: true, ...jobProgress(log) } });
    assert.equal(v.status, 'Preparing the run');
    assert.equal(v.tasks[0].mine, false);
    assert.equal(v.focusPr, undefined);
    assert.equal(jobProgress(log + '\n› Claiming core/catalog-title-clean: Clean').step, 4);
  }
});

test('task credit cannot turn a closed attempt into a merge or another PR into this worker’s result', () => {
  const data = snapshot();
  const github = { closed: true, reason: 'Closed without merging.' };
  data.tasks[0].state = 'done';
  const v = projectView(data, { task: ref, run: runResult('submitted', pr.replace('244', '236')), github });
  assert.equal(v.status, github.reason);
  assert.equal(v.focusPr, 236);
  assert.equal(v.tasks[0].pr, undefined);
  Object.assign(data.tasks[0], { state: 'review', pr: 244 });
  for (const status of ['held', 'empty', 'failed', 'lost-claim']) {
    const run = runResult(status);
    const view = projectView(data, { task: ref, run, github });
    assert.equal(view.status, run.report);
    assert.equal(view.focusPr, undefined);
    assert.equal(view.tasks[0].pr, 244);
    assert.doesNotMatch(view.text, /pull\/244/);
  }
});
