import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalRepo } from '../site/proposal-repo.mjs';
import { eligibility } from '../site/proposal-eligibility.mjs';
import { proposalDraft } from '../site/proposal-draft.mjs';
import { prepareProposal } from '../site/submit-project.mjs';

const repo = 'team/repo.js', id = 132;
const data = { id, full_name: 'Team/Repo.js', private: false, archived: false, disabled: false };
const lookup = async slug => {
  assert.equal(slug, repo);
  return { status: 200, data };
};

test('normalize public GitHub roots before lookup and reject ambiguous addresses', async () => {
  for (const value of [repo, ' TEAM/Repo.js/ ', ' https://github.com/Team/Repo.js/ ']) {
    assert.equal(proposalRepo(value), repo);
  }
  let reads = 0;
  for (const input of [null, {}, '//a/b', '--bad/r', 'a/b#c', 'a/b?x', 'a/b/c', 'a/..', 'a/%2f',
    'https://a@github.com/a/b', 'https://github.com:443/a/b', 'https://github.com/a/../b/c']) {
    assert.deepEqual(await prepareProposal(input, 'goal', () => reads++), { state: 'invalid' });
  }
  assert.equal(reads, 0);
});

test('metadata errors, moved projects and private repositories never produce drafts', async () => {
  for (const [override, state] of [[{ id: 0 }, 'unavailable'], [{ archived: true }, 'archived'],
    [{ full_name: 'team/other' }, 'moved'], [{ disabled: true }, 'unavailable'],
    [{ private: true, full_name: 'secret/org' }, 'unavailable'], [{ archived: null }, 'unavailable']]) {
    const read = async () => ({ status: 200, data: { ...data, ...override } });
    assert.deepEqual(await prepareProposal(repo, 'do this', read), { state });
  }
  for (const status of [403, 429, 500, 502]) assert.equal(eligibility(repo, { status }), 'retry');
  assert.equal(eligibility(repo, { status: 404 }), 'unavailable');
  assert.deepEqual(await prepareProposal(repo, 'do this', async () => { throw Error('timeout'); }), { state: 'retry' });
});

test('draft has an exact marker, a single public destination and a safely encoded goal', async () => {
  const goal = 'Help #1 &labels=x? + 你好';
  const result = await prepareProposal('Team/Repo.js', '  ' + goal + '  ', lookup);
  assert.equal(result.state, 'draft');
  const url = new URL(result.url);
  assert.equal(url.origin + url.pathname, 'https://github.com/serg1210/swarm/issues/new');
  assert.deepEqual([...url.searchParams.keys()], ['title', 'body']);
  assert.equal(url.searchParams.get('title'), '[Project] ' + repo);
  const body = url.searchParams.get('body');
  assert.equal(body.split('\n')[0], '<!-- swarm-project:v1 132 team/repo.js -->');
  assert.ok(body.includes('https://github.com/' + repo) && body.endsWith(goal));
  for (const bad of ['  ', 'a\nb', '\tfoo', 'a\u0085', 'x'.repeat(281), '<!--', '-->', null]) {
    assert.equal(proposalDraft({ repo, id, goal: bad }), null);
  }
  for (const bad of [0, 1.1, '7', 2 ** 53]) assert.equal(proposalDraft({ repo, id: bad, goal }), null);
  assert.equal(proposalDraft({ repo: 'Org/App', id, goal }), null);
});
