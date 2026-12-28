import test from 'node:test';
import assert from 'node:assert/strict';
import { firstCard } from '../site/first.mjs';

const card = (task, others = [], pulls = []) => firstCard([
  { id: 'web', name: 'Web', repo: 'org/app', tasks: [{ ref: 'web/fix', title: 'Fix <the> menu', size: 'S', ...task }, ...others] },
], '?task=web%2Ffix&projectKey=org%2Fapp%23web', 0, pulls);
const spare = { ref: 'web/spare', title: 'Another task', size: 'S', state: 'o' };

test('the card says exactly why the linked task cannot be started', () => {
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
    const html = card({ state }, others);
    assert.ok(html.startsWith(`<h2>Fix &lt;the&gt; menu</h2><p>org/app · web/fix ${reason}</p>`), html);
    assert.match(html, /<a href="\?">Find another task<\/a>/);
    assert.doesNotMatch(html, /swarm first|data-preview|Another task</);
    assert.equal(html.includes('data-discover'), !others.length, 'other help is offered only when no task is open');
  }
});

test('pull request links belong to a submitted or finished task, with or without other open tasks', () => {
  for (const others of [[], [spare]]) {
    for (const state of ['r', 'm']) assert.match(card({ state, pr: { n: 7 } }, others), /org\/app\/pull\/7">View pull request #7<\/a> .*pull\/7\/checks/);
    assert.doesNotMatch(card({ state: 'w', pr: { n: 7 } }, others), /pull\/7/);
    assert.doesNotMatch(card({ state: 'm' }, others), /View PR/);
  }
  assert.match(card({ state: 'm', pr: { n: 7 } }, [], [{ n: 42 }]), /View pull request #7[\s\S]*data-review="42"/);
});

test('a link to a task that is not in the list keeps its card', () => {
  assert.match(card({ ref: 'web/other', state: 'w' }, [spare]), /<h2>The linked task is missing or no longer open\.<\/h2>/);
  assert.match(card({ ref: 'web/other', state: 'w' }), /<h2>The linked task is missing or no longer open\.<\/h2>[\s\S]*data-discover/);
});
