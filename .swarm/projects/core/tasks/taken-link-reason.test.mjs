import test from 'node:test';
import assert from 'node:assert/strict';
import { firstCard } from '../../../../site/first.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const spare = { ref: 'core/spare', title: 'Another task', size: 'S', state: 'o' };
const badge = (state, extra) => ({ ref: 'core/badge', title: 'Add a README <badge>', size: 'S', state, ...extra });
const card = (task, others = [spare], pulls = []) =>
  firstCard([{ id: 'core', name: 'Core', tasks: [task, ...others].filter(Boolean) }], '?task=core/badge', 0, pulls);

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
      assert.match(html, /<h2>Add a README &lt;badge&gt;<\/h2>/, state);
      assert.match(text(html), /serg1210\/swarm · core\/badge/, state);
      assert.match(text(html), reason, state);
      assert.doesNotMatch(html, /missing or no longer open|--task|data-preview/, state);
      if (others.length) assert.match(html, /href="\?"[^>]*>Find another task/, state);
    }
  }
  assert.doesNotMatch(text(card(badge('u'))), /no longer open/);
  const other = text(card(badge('x')));
  assert.match(other, /is no longer open\./);
  assert.doesNotMatch(other, /undefined|A pull request|already done|not confirmed/);
});

test('a task with a pull request keeps its links and gains the reason', () => {
  for (const state of ['r', 'm']) {
    const html = card(badge(state, { pr: { n: 35 } }));
    assert.match(html, /href="https:\/\/github\.com\/serg1210\/swarm\/pull\/35"/);
    assert.match(html, /pull\/35\/checks/);
    assert.match(text(html), reasons[state]);
  }
});

test('with nothing else open the visitor still gets another way to help', () => {
  const html = card(badge('w'), [], [{ n: 42 }]);
  assert.match(html, /data-review="42"/);
  assert.match(html, /data-discover/);
});

test('unknown links, invalid links and open tasks keep their cards', () => {
  assert.match(text(card(null)), /The linked task is missing or no longer open\./);
  assert.match(text(firstCard([], '?task=NOPE')), /invalid task reference/);
  const open = card(badge('o'));
  assert.match(open, /--task core\/badge</);
  assert.doesNotMatch(open, /no longer open|not confirmed/);
});
