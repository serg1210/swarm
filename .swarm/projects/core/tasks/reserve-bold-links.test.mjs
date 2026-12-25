import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceIssues } from '../../../../src/refill-queue.mjs';

const repo = 'team/app';
async function taken(body, title = 'Direct change') {
  const pull = { number: 900, title, body, head: { ref: 'fix', sha: 'a'.repeat(40), repo: { full_name: 'someone/app' } } };
  const board = { repo, repoPath: '/repos/' + repo, api: async (method, url) => {
    assert.equal(method, 'GET');
    return url.includes('/pulls?state=open') ? [pull] : [];
  } };
  return [...new Set((await sourceIssues({ board, mirror: { projects: [] } })).taken)];
}

test('bold and italic asterisks do not hide the issue a pull request fixes', async () => {
  for (const body of ['Fixes **#12**', '**Fixes** #12', '**Fixes:** #12', '**Fixes**: #12', '*Closes* #12', 'Closes *#12*',
    '- **Fixes** #12', 'Adds a guard. Resolves **#12**.', '**Fixes** https://github.com/team/app/issues/12',
    'Fixes **https://github.com/team/app/issues/12**', '**#12**']) {
    assert.deepEqual(await taken(body), [12], body);
  }
  assert.deepEqual(await taken('Fixes **#12**, **#13** and **#14**'), [12, 13, 14]);
});

test('a bold link without a keyword is still only an example', async () => {
  for (const body of ['**#12** was an example in this test.', 'See **#12** for context.', '**Note:** #12 looks similar.',
    '**Fixes** the crash described near #12', 'Fixes **other/app#12**', '**Fixes** https://github.com/other/app/issues/12']) {
    assert.deepEqual(await taken(body), [], body);
  }
  assert.deepEqual(await taken('Fixes **#12**. See **#13** for context.'), [12]);
});

test('plain references keep working', async () => {
  for (const body of ['Fixes #12', '**Fixes #12**', '- #12', '* #12', 'Closes TEAM/app#12.', 'Refs: #12']) {
    assert.deepEqual(await taken(body), [12], body);
  }
  assert.deepEqual(await taken('Fixes #12, #13, and #14'), [12, 13, 14]);
  assert.deepEqual(await taken('Closes #12. A replay selected #13 and then #14.'), [12]);
  assert.deepEqual(await taken(null, 'Render the queue (#12)'), [12]);
});
