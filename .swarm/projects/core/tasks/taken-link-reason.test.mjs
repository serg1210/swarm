import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const spare = { ref: 'core/spare', title: 'Another task', size: 'S', state: 'o' };
const badge = (state, extra) => ({ ref: 'core/badge', title: 'Add a README <badge>', size: 'S', state, ...extra });
// The start block leads the project page and ends where the progress strip begins.
const card = (task, others = [spare]) => {
  const tasks = [task, ...others].filter(Boolean);
  return projectLayers({ id: 'core', name: 'Core', tasks, open: others.length, working: 0, review: 0 }, { picked: 'core/badge' })
    .split('<div class="progress">')[0];
};

const reasons = {
  w: /is no longer open\. Someone(?:'|’|&rsquo;)s AI is working on it now\./,
  q: /is no longer open\. It is claimed, with no recent signal\./,
  r: /is no longer open\. A pull request for it is open\./,
  m: /is no longer open\. It is already done\./,
  u: /is not confirmed as available right now\./,
};

test('a linked task that is not open shows its title and the reason', () => {
  for (const [state, reason] of Object.entries(reasons)) {
    for (const others of [[spare], []]) {
      const html = card(badge(state), others);
      assert.match(html, /<h2[^>]*>Add a README &lt;badge&gt;<\/h2>/, state);
      assert.match(text(html), reason, state);
      assert.doesNotMatch(html, /missing or no longer open|id="cmd"|id="work"|Another task/, state);
      assert.match(html, /id="reset-pick">Choose another open task/, state);
    }
  }
  assert.doesNotMatch(text(card(badge('u'))), /no longer open/);
  for (const state of ['x', 'constructor', undefined]) {
    const other = text(card(badge(state)));
    assert.match(other, /is no longer open\./);
    assert.doesNotMatch(other, /undefined|A pull request|already done|not confirmed/);
  }
});

test('a task with a pull request keeps its link and gains the reason', () => {
  for (const state of ['r', 'm']) {
    const html = card(badge(state, { pr: { n: 35 } }));
    assert.match(html, /href="https:\/\/github\.com\/serg1210\/swarm\/pull\/35"/);
    assert.match(text(html), reasons[state]);
  }
});

test('a task that is not listed and an open task keep their start blocks', () => {
  assert.match(text(card(null)), /This task is no longer open\./);
  const open = card(badge('o'));
  assert.match(open, /id="cmd"/);
  assert.doesNotMatch(open, /no longer open|not confirmed/);
});
