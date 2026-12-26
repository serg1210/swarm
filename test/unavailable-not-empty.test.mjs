import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCard, projectLayers, visionView, trailerFrames } from '../site/project-list.mjs';

const read = {
  id: 'app', key: 'org/app#app', repo: 'org/app', name: 'App', vision: 'An app.', tasks: [], milestones: [],
  available: true, availabilityKnown: true, merged: 0, open: 0, working: 0, review: 0, current: null, sessions: [], stats: {},
};
const unread = { ...read, available: false, availabilityKnown: false, reviewsUnknown: true, offline: true };
const progress = p => trailerFrames(p)[1];
const count = (html, words) => html.split(words).length - 1;

test('each view of an unread project says its data is unavailable instead of guessing', () => {
  assert.match(projectCard(unread), /<span class="muted small">Project data unavailable<\/span>/);
  assert.match(projectLayers(unread, { active: 'Overview' }), /<span class="muted small">Project data unavailable<\/span>/);
  for (const active of ['Tasks', 'Versions']) {
    assert.match(projectLayers(unread, { active }), /<p class="pad">Project data unavailable\.<\/p>/, active);
  }
  assert.match(visionView(unread), /Where it stands<\/h3><p>Project data unavailable\.<\/p>/);
  assert.match(visionView(unread), /<li>Project data unavailable\.<\/li>/);
  assert.deepEqual(progress(unread), ['Progress', 'Project data unavailable']);
  assert.match(projectCard(unread), /Data unavailable<\/span>/, 'the label stays');
  assert.equal(count(projectCard(unread), '—'), 4, 'the unknown counts stay');
});

test('an empty project that was read is empty, even while its activity is unknown', () => {
  for (const p of [read, { ...read, availabilityKnown: false, reviewsUnknown: true }, { ...read, available: undefined }]) {
    assert.match(visionView(p), /Where it stands<\/h3><p>No tasks yet\.<\/p>/);
    assert.deepEqual(progress(p), ['Progress', 'No tasks yet']);
    assert.match(projectCard(p), /<span class="muted small">No tasks yet<\/span>/);
  }
});

test('a project that has tasks keeps them when its data is no longer available', () => {
  const kept = { ...unread, merged: 1, tasks: [{ ref: 'app/a', title: 'First', state: 'm' }, { ref: 'app/b', title: 'Second', state: 'u' }] };
  assert.match(visionView(kept), /1 of 2 tasks done\. Waiting for current activity\./);
  assert.deepEqual(progress(kept), ['Progress', '1 of 2 tasks done']);
  assert.match(projectCard(kept), /1 \/ 2 done/);
  assert.match(projectLayers(kept, { active: 'Versions' }), /No versions planned\./);
});
