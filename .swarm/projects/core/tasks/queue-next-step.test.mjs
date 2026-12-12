import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/cards.mjs';

test('the empty project header points to real work or the guide', () => {
  const header = tasks => projectLayers({ id: 'core', name: 'Demo', tasks }).split('<details')[0];
  const review = (n, url) => ({ ref: 'core/t' + n, state: 'r', title: 'Review', pr: { n, url, who: 'a' } });
  const good = review(4, 'https://github.com/a/b/pull/4');
  const html = header([review(3, 'javascript:bad()'), good]);
  assert.match(html, /Read pull request/i);
  assert.match(html, /href="https:\/\/github.com\/a\/b\/pull\/4"/);
  assert.doesNotMatch(html, /javascript:/i);
  assert.match(header([]), /Add a task/i);
  assert.match(header([]), /href="https:\/\/github.com\/serg1210\/swarm\/blob\/main\/docs\/ADOPTING.md"/);
  assert.doesNotMatch(header([good, { ref: 'core/free', title: 'Open', state: 'o' }]), /Read pull request|Add a task/i);
});
