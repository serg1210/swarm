import test from 'node:test';
import assert from 'node:assert/strict';
import { issueSource } from '../../../../src/import-issue.mjs';

const url = 'https://github.com/Org/Repo/issues/73';

test('a link to a comment reads as its issue', () => {
  assert.deepEqual(issueSource(url + '#issuecomment-123'), issueSource(url));
  assert.deepEqual(issueSource(url + '/#issue-1'), issueSource(url));
  assert.equal(issueSource(url + '#issuecomment-123').url, 'https://github.com/org/repo/issues/73');
});

test('other links are still refused', () => {
  for (const bad of [url + '?q=1', url + '?q=1#x', url.replace('issues', 'pull') + '#x', url.replace('github.com', 'example.com') + '#x', url + '4x#y']) {
    assert.throws(() => issueSource(bad), /GitHub issue URL/, bad);
  }
});
