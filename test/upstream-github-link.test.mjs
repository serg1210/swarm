import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settled } from 'node:timers/promises';
import { browseWork } from '../site/upstream.mjs';

const root = 'https://github.com/acme/app';

// Returns the "Open this list on GitHub" link and the API path of the list shown above it.
async function shown(selection, { ok = true, type = 'User' } = {}) {
  const panel = { innerHTML: '', focus() {} };
  const paths = [];
  const request = async path => {
    paths.push(path);
    return { ok, json: async () => [], headers: new Headers() };
  };
  const work = browseWork({ full_name: 'Acme/App', id: 1, owner: { type } }, panel, request, m => m);
  if (selection) work.select(selection);
  await settled();
  return { link: /href="([^"]+)"[^>]*>Open this list on GitHub/.exec(panel.innerHTML)?.[1], path: paths.at(-1), html: panel.innerHTML };
}

test('each tab links to the same items on GitHub as it lists', async () => {
  for (const [browse, state, target] of [
    ['closed', 'issues?state=closed', '/issues?q=is%3Aissue+is%3Aclosed'],
    ['all', 'issues?state=all', '/issues?q=is%3Aissue'],
    ['pulls', 'pulls?state=all', '/pulls?q=is%3Apr'],
    ['open', 'issues?state=open', '/issues'],
    ['milestones', 'milestones?state=all', '/milestones'],
  ]) {
    const { link, path } = await shown({ browse });
    assert.equal(link, root + target, browse);
    assert.ok(path.startsWith('repos/acme/app/' + state), path);
  }
});

test('the first view, before any tab is selected, links to all issues', async () => {
  assert.equal((await shown()).link, root + '/issues?q=is%3Aissue');
});

test('a failed list keeps the matching link', async () => {
  const { link, html } = await shown({ browse: 'closed' }, { ok: false });
  assert.match(html, /Could not load GitHub items/);
  assert.equal(link, root + '/issues?q=is%3Aissue+is%3Aclosed');
});

test('a milestone and the owner’s boards keep their own links', async () => {
  assert.equal((await shown({ browse: 'milestone', number: '3' })).link, root + '/milestone/3');
  assert.equal((await shown({ browse: 'boards' })).link, 'https://github.com/users/acme/projects');
  assert.equal((await shown({ browse: 'board', number: '7' }, { type: 'Organization' })).link,
    'https://github.com/orgs/acme/projects/7');
});
