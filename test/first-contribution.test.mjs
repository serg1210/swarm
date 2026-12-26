import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers, pullLinks } from '../site/project-list.mjs';
import { joinResult } from '../site/join-confirm.mjs';
import { taskLink } from '../site/target-links.mjs';

const repo = 'team/app', ref = 'app/fix';
const task = { ref, title: 'Fix upload', outcome: 'Keep the original file', state: 'o', size: 'S' };
const project = { id: 'app', repo, name: 'App', tasks: [task],
  milestones: [{ title: 'v1', benefit: 'Upload <photos>', tasks: [task] }] };
const pending = { repo, ref, login: 'sam', sentAt: 1000 };
const claim = { repo, ref, login: 'Sam', kind: 'claimed', at: 1500 };
const submitted = { ...claim, key: '0123abcd', kind: 'submitted', pr: 4, at: 3000 };
const receipt = { task: ref, handle: 'sam', worker: '0123abcd12345678', ts: new Date(2300).toISOString() };
const merged = { repo, ref, kind: 'merged', pr: 4, at: 5000, receipt };
const panel = (p, result) => projectLayers(p, { picked: ref, result });

test('the start block names the task, its goal, what one attempt does and what it publishes', () => {
  for (const html of [projectLayers(project, {}), panel(project)]) {
    assert.match(html, /Fix upload<\/h2>\s*<p class="outcome">Keep the original file/);
    assert.match(html, /one attempt and runs the project’s checks/);
    assert.match(html, /a fork, a task claim,\s+progress updates and a pull request under your GitHub account/);
    assert.ok(html.includes('id="desktop-link">https://serg1210.github.io/swarm/' + taskLink(repo, ref).replaceAll('&', '&amp;') + '<'));
  }
  assert.match(projectLayers(project, { active: 'Versions' }), /Upload &lt;photos&gt;/);
  assert.doesNotMatch(projectLayers({ ...project, availabilityKnown: false }, {}), /Fix upload<\/h2>|id="cmd"|id="work"/);
});

test('delivered, running and submitted retain the selection and do not invite a duplicate run', () => {
  const view = (rows, active = true) => joinResult(pending, rows, 6000, { active });
  assert.match(view([]).text, /Delivered.*Waiting for GitHub/);
  assert.match(view([claim]).text, /Running/);
  assert.doesNotMatch(view([claim], false).text, /Running/);
  assert.match(joinResult(pending, [], 65000, { syncedAt: 64000 }).text, /before retrying/);
  for (const [state, rows] of [['o', []], ['w', [claim]], ['r', [submitted]]]) {
    const result = view(rows);
    assert.doesNotMatch(result.text, /verified|merged/i);
    const html = panel({ ...project, tasks: [{ ...task, state }] }, result);
    assert.match(html, /Fix upload/);
    assert.doesNotMatch(html, /no longer open|Use any open task|id="work"|id="cmd"/);
  }
  assert.match(panel(project, joinResult(pending, [], 65000, { syncedAt: 64000 })), /connect --runner claude/);
  assert.doesNotMatch(panel(project, joinResult(pending, [], 65000)), /id="cmd"/);
  const stopped = view([{ ...claim, kind: 'released' }]);
  assert.match(stopped.text, /released/);
  assert.match(panel(project, stopped), /connect --runner claude/);
});

test('verification follows the exact submission and its signed receipt, independent of feed order', () => {
  const result = (...rows) => joinResult(pending, rows, 6000);
  assert.equal(result(merged, claim, submitted).state, 'verified');
  assert.equal(result(submitted, merged).worker, receipt.worker);
  assert.equal(result(submitted, { ...merged, kind: 'closed' }).state, 'closed');
  for (const patch of [{ pr: 5 }, { repo: 'other/app' }, { ref: 'app/other' }, { at: 2300 }, { at: 6200 }]) {
    assert.equal(result(submitted, { ...merged, ...patch }).state, 'submitted');
  }
  for (const patch of [{ task: 'app/other' }, { handle: 'pat' }, { worker: 'abcd012312345678' }, { ts: new Date(100).toISOString() }]) {
    assert.equal(result(submitted, { ...merged, receipt: { ...receipt, ...patch } }).state, 'merged');
  }
  assert.equal(result(merged, { ...submitted, login: 'pat' }).state, 'waiting');
  assert.equal(result(merged, { ...submitted, pr: '4' }).state, 'unconfirmed');
});

test('a refreshed link offers the matching pull request without another start', () => {
  const updated = { ...project, tasks: [{ ...task, state: 'r', pr: { n: 4, url: 'javascript:evil' } }] };
  const html = panel(updated);
  assert.match(html, /This task is no longer open\. A pull request for it is open\.<\/p>\s*<p class="links"><a href="https:\/\/github.com\/team\/app\/pull\/4">Read pull request #4<\/a>/);
  assert.match(html, /id="reset-pick">Use any open task</);
  assert.doesNotMatch(html, /javascript:|id="work"|id="cmd"/);
  assert.equal(pullLinks(repo, -1), '');
  assert.equal(pullLinks('bad/path" onclick="', 4), '');
});
