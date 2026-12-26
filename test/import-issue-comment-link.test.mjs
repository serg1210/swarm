import test from 'node:test';
import assert from 'node:assert/strict';
import { issueSource, importDraft } from '../src/import-issue.mjs';

const url = 'https://github.com/Org/Repo/issues/73';

test('a # fragment after the issue number is ignored', () => {
  const bare = issueSource(url);
  for (const fragment of ['#issuecomment-123', '/#issuecomment-123', '#issue-1', '#']) {
    assert.deepEqual(issueSource(url + fragment), bare, fragment);
  }
});

test('a draft from a comment link records the bare issue url', () => {
  const issue = { title: 'Improve export', html_url: url, isPR: false, state: 'open' };
  const draft = importDraft(issueSource(url + '#issuecomment-123'), issue);
  assert.equal(draft, importDraft(issueSource(url), issue));
  assert.doesNotMatch(draft, /issuecomment/);
});

test('a fragment does not let any other link through', () => {
  for (const bad of [
    url + '?q=1#issuecomment-123',
    url + '/events#issuecomment-123',
    url + '#a b',
    url + '#a\nb',
    url.replace('/73', '/0') + '#issuecomment-123',
    url.replace('/73', '') + '#73',
    url.replace('issues', 'pull') + '#issuecomment-123',
    url.replace('github.com', 'example.com') + '#issuecomment-123',
    url.replace('Repo', '..') + '#issuecomment-123',
    url.replace('Org', '-org') + '#issuecomment-123',
  ]) assert.throws(() => issueSource(bad), /GitHub issue URL/, bad);
});
