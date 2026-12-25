import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCard, projectLayers, visionView, trailerFrames } from '../../../../site/project-list.mjs';

const text = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const project = {
  id: 'demo', key: 'acme/demo#demo', repo: 'acme/demo', name: 'Demo', vision: 'A demo.', tasks: [], milestones: [],
  available: true, merged: 0, open: 0, working: 0, review: 0, current: null, sessions: [], pace: null, spend: null, stats: {},
};
const unread = { ...project, available: false, availabilityKnown: false, reviewsUnknown: true, offline: true };
const cell = (p) => text(/<td class="c-prog">([\s\S]*?)<\/td>/.exec(projectCard(p, []))[1]);
const tab = (p, active) => text(/id="project-panel"[^>]*>([\s\S]*)<\/section>/.exec(projectLayers(p, { active }))[1]);
const slide = (p) => trailerFrames(p).find(([name]) => name === 'Progress')[1];
const guess = /No tasks|No versions|0 of 0|Waiting for current activity/;

test('a project that could not be read never claims to be empty', () => {
  const views = { card: cell(unread), overview: tab(unread, 'Overview'), tasks: tab(unread, 'Tasks'),
    versions: tab(unread, 'Versions'), vision: text(visionView(unread)), trailer: slide(unread) };
  for (const [name, view] of Object.entries(views)) {
    assert.match(view, /Project data unavailable/, name);
    assert.doesNotMatch(view, guess, name);
  }
});

test('a project that was read and has no tasks says so without zero counts', () => {
  for (const view of [text(visionView(project)), slide(project)]) {
    assert.match(view, /No tasks yet/);
    assert.doesNotMatch(view, /0 of 0|\b0 (open|working|with)\b|unavailable/);
  }
  assert.equal(cell(project), 'No tasks yet');
  assert.match(tab(project, 'Tasks'), /No tasks published yet\./);
  assert.match(tab(project, 'Versions'), /No versions planned\./);
  assert.match(text(visionView(project)), /No versions planned yet\./);
});

test('a project with tasks keeps its counts', () => {
  const busy = { ...project, merged: 1, open: 1, tasks: [
    { ref: 'demo/a', title: 'First', state: 'm' }, { ref: 'demo/b', title: 'Second', state: 'o' }] };
  assert.match(text(visionView(busy)), /1 of 2 tasks done\. 1 open, 0 working, 0 with an open PR\./);
  assert.equal(slide(busy), '1 of 2 tasks done · 0 with an open PR');
  assert.match(cell(busy), /1 \/ 2 done/);
  assert.doesNotMatch(tab(busy, 'Tasks'), /unavailable|No tasks/);
});
