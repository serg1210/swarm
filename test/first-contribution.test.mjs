import test from 'node:test';
import assert from 'node:assert/strict';
import { firstCard, pullLinks } from '../site/first.mjs';
import { projectLayers } from '../site/project-list.mjs';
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
const panel = (p, result) => projectLayers(p, { active: 'Contribute', picked: ref, result });

test('preview and consent specify the same task, its goal and what one attempt buys', () => {
  for (const html of [firstCard([project], taskLink(repo, ref)), panel(project)]) {
    assert.ok(html.includes('team/app · app/fix'));
    assert.match(html, /Fix upload.*\s+.*Keep the original file/);
    assert.match(html, /v1 · Upload &lt;photos&gt;/);
    assert.match(html, /quota.*one attempt.*project checks/);
    assert.match(html, /public pull request/);
  }
  assert.doesNotMatch(firstCard([{ ...project, availabilityKnown: false }]), /data-preview/);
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
  assert.match(panel(project, joinResult(pending, [], 65000, { syncedAt: 64000 })), /connect --repo team\/app --task app\/fix/);
  assert.doesNotMatch(panel(project, joinResult(pending, [], 65000)), /id="cmd"/);
  const stopped = view([{ ...claim, kind: 'released' }]);
  assert.match(stopped.text, /released/);
  assert.match(panel(project, stopped), /connect --repo team\/app --task app\/fix/);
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

test('a refreshed link offers the matching pull request and checks without another start', () => {
  const updated = { ...project, tasks: [{ ...task, state: 'r', pr: { n: 4, url: 'javascript:evil' } }] };
  for (const html of [firstCard([updated], taskLink(repo, ref)), panel(updated)]) {
    assert.match(html, /href="https:\/\/github.com\/team\/app\/pull\/4"/);
    assert.match(html, /href="https:\/\/github.com\/team\/app\/pull\/4\/checks"/);
    assert.doesNotMatch(html, /javascript:|data-preview|id="work"|id="cmd"/);
  }
  assert.equal(pullLinks(repo, -1), '');
  assert.equal(pullLinks('bad/path" onclick="', 4), '');
});
