import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { browseWork } from '../../../../site/upstream.mjs';

async function githubLink(mode) {
  const panel = { innerHTML: '', focus() {} };
  const request = async () => ({ ok: true, json: async () => [], headers: new Headers() });
  const work = browseWork({ full_name: 'acme/app', id: 1, owner: { type: 'User' } }, panel, request, (m) => m);
  work.select({ browse: mode });
  await wait(20);
  return /href="([^"]+)"[^>]*>Open this list on GitHub/.exec(panel.innerHTML)?.[1];
}

test('the link shows the same state as the list', async () => {
  assert.equal(await githubLink('closed'), 'https://github.com/acme/app/issues?q=is%3Aissue+is%3Aclosed');
  assert.equal(await githubLink('all'), 'https://github.com/acme/app/issues?q=is%3Aissue');
  assert.equal(await githubLink('pulls'), 'https://github.com/acme/app/pulls?q=is%3Apr');
});

test('open issues and milestones keep their links', async () => {
  assert.equal(await githubLink('open'), 'https://github.com/acme/app/issues');
  assert.equal(await githubLink('milestones'), 'https://github.com/acme/app/milestones');
});
