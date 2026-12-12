import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/cards.mjs';

const GUIDE = 'https://github.com/serg1210/swarm/blob/main/docs/ADOPTING.md';
const review = (n, url) => ({ ref: 'core/r' + n, state: 'r', title: 'Review ' + n, pr: { n, url, who: 'a' } });
const header = (tasks, opts) => projectLayers({ id: 'core', name: 'Demo', tasks }, opts).split('<details')[0];

test('with nothing open the header links the first reviewable pull request', () => {
  const html = header([review(2, 'javascript:alert(1)'), review(3, 'not a url'), review(4, 'http://x.test/4'),
    { ref: 'core/m', state: 'm', title: 'Done' }, review(5, 'https://github.com/a/b/pull/5'), review(6, 'https://github.com/a/b/pull/6')]);
  assert.match(html, /<a class="next-step" href="https:\/\/github\.com\/a\/b\/pull\/5">Read pull request #5<\/a>/);
  assert.doesNotMatch(html, /javascript:|not a url|http:\/\/|pull\/6|Add a task/);
  assert.match(html, /id="work" disabled>Nothing open</);
});

test('without a reviewable pull request the header links the maintainer guide', () => {
  for (const tasks of [[], undefined, [review(1, 'javascript:x')], [{ ref: 'core/w', state: 'w', title: 'Busy' }]]) {
    const html = header(tasks);
    assert.ok(html.includes(`<a class="next-step" href="${GUIDE}">Add a task</a>`));
    assert.doesNotMatch(html, /Read pull request|javascript:/);
    assert.match(html, /id="work" disabled/);
  }
});

test('an open task or an explicit selection keeps the current action', () => {
  const tasks = [review(4, 'https://github.com/a/b/pull/4'), { ref: 'core/free', title: 'Open', state: 'o' }];
  const html = header(tasks);
  assert.match(html, /id="work" >Work on &quot;Open&quot;/);
  assert.doesNotMatch(html, /next-step|Read pull request|Add a task/);
  const picked = header([review(4, 'https://github.com/a/b/pull/4')], { pickedRef: 'core/gone' });
  assert.match(picked, /id="work" disabled>Task unavailable/);
  assert.doesNotMatch(picked, /next-step|Read pull request|Add a task/);
});

test('an open task list keeps one outbound link and the header points at its row', () => {
  const url = 'https://github.com/a/b/pull/7';
  const html = projectLayers({ id: 'core', name: 'Demo', tasks: [review(7, url)] }, { open: 'tasks' });
  assert.equal(html.split(url).length, 2);
  assert.match(html, /<a class="next-step" href="#task-pr-7">Read pull request #7<\/a>/);
  assert.match(html, /<a id="task-pr-7" href="https:\/\/github\.com\/a\/b\/pull\/7">/);
});

test('header text is escaped', () => {
  const html = header([{ ...review(8, 'https://x.test/"><img src=x>'), pr: { n: '<b>8', url: 'https://x.test/"><img src=x>', who: 'a' } }]);
  assert.doesNotMatch(html, /<img|<b>/);
  assert.match(html, /Read pull request #&lt;b&gt;8/);
});
