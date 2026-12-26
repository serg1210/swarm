import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';

const spare = { ref: 'web/spare', title: 'Another task', size: 'S', state: 'o' };
const start = (task, others = [], repo = 'org/app') => projectLayers({ id: 'web', name: 'Web', repo, open: others.length, working: 0, review: 0,
  tasks: [{ ref: 'web/fix', title: 'Fix <the> menu', size: 'S', ...task }, ...others] }, { picked: 'web/fix' }).split('<div class="progress">')[0];

test('the start block says exactly why the linked task cannot be started', () => {
  for (const [state, reason] of [
    ['w', 'is no longer open. Someone&#39;s AI is working on it now.'],
    ['q', 'is no longer open. It is claimed, with no recent signal.'],
    ['r', 'is no longer open. A pull request for it is open.'],
    ['m', 'is no longer open. It is already done.'],
    ['u', 'is not confirmed as available right now.'],
    ['blocked', 'is no longer open.'],
    ['constructor', 'is no longer open.'],
    [undefined, 'is no longer open.'],
  ]) for (const others of [[], [spare]]) {
    const html = start({ state }, others);
    assert.ok(html.includes(`Fix &lt;the&gt; menu</h2>`), html);
    assert.ok(html.includes(`<p>This task ${reason} </p>`), html);
    assert.match(html, /id="reset-pick"/);
    assert.doesNotMatch(html, /id="cmd"|id="work"|Another task/);
  }
});

test('the pull request link belongs to the task\'s own repository and needs a number', () => {
  for (const state of ['r', 'm']) assert.match(start({ state, pr: { n: 7 } }), /open\.[^<]*<a href="https:\/\/github\.com\/org\/app\/pull\/7">/);
  assert.doesNotMatch(start({ state: 'm' }), /pull\//);
  assert.doesNotMatch(start({ state: 'r', pr: { n: 'javascript:x' } }), /javascript|pull\//);
});

test('a link to a task that is not in the list says it is no longer open', () => {
  assert.match(start({ ref: 'web/other', state: 'w' }, [spare]), /<p>This task is no longer open\. <\/p>/);
});
