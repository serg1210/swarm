import test from 'node:test';
import assert from 'node:assert/strict';
import { readProposals } from '../site/proposal-feed.mjs';
import { proposalHistory } from '../site/proposal-history.mjs';
import { proposalRecord } from '../site/proposal-record.mjs';
import { trackProposal } from '../site/track-project.mjs';

const key = { repo: 'team/app', id: 37 };
const issue = (number, state = 'open') => ({ number, state, title: '[Project] team/app',
  body: '<!-- swarm-project:v1 37 team/app -->\r\nTest', html_url: 'https://github.com/serg1210/swarm/issues/' + number });
const ordinary = page => Array.from({ length: 100 }, (_, i) => ({ number: (page - 1) * 100 + i + 1 }));

test('only matching issues with one exact first-line marker produce a receipt', () => {
  const row = issue(9);
  assert.deepEqual(proposalRecord(row), { ...key, number: 9, state: 'open', url: row.html_url });
  for (const patch of [{ number: 7 }, { state: 'merged' }, { pull_request: {} }, { title: 'approved' },
    { html_url: 'https://example.com/9' }, { body: row.body + '\n' + row.body }, { body: ' ' + row.body },
    { body: row.body.replace('37', '037') }, { body: row.body.replace('37', '9007199254740992') }]) {
    assert.equal(proposalRecord({ ...row, ...patch }), null);
  }
});

test('paginated lookup prefers the earliest open issue, then the newest closed issue', async () => {
  const batch = ordinary(1);
  batch[5] = issue(6, 'closed');
  const pages = [];
  const get = async page => {
    pages.push(page);
    return page === 1 ? batch : [issue(101), issue(102, 'closed'), issue(103)];
  };
  assert.deepEqual(await trackProposal(key, get, []), { state: 'pending', url: issue(101).html_url });
  assert.deepEqual(pages, [1, 2]);
  const rows = Object.freeze([issue(1, 'closed'), issue(2, 'closed'), issue(2, 'closed')].map(proposalRecord));
  assert.deepEqual(proposalHistory(key, rows, true), { state: 'closed', record: rows[1] });
  assert.equal(proposalHistory({ ...key, id: 38 }, rows, false).state, 'unknown');
});

test('a repeated, malformed, interrupted or bounded page never authorizes a duplicate', async () => {
  const first = ordinary(1);
  first[1] = issue(2);
  for (const second of [async () => first, async () => [null], async () => { throw Error('offline'); }]) {
    const result = await readProposals(async p => p === 1 ? first : second(), proposalRecord);
    assert.equal(result.complete, false);
    assert.deepEqual(result.records, [proposalRecord(first[1])]);
  }
  let pages = 0;
  const result = await readProposals(async () => ordinary(++pages), proposalRecord);
  assert.equal(pages, 20);
  assert.equal(result.complete, false);
  assert.equal((await trackProposal(key, async () => null, [])).state, 'unknown');
});

test('a draft is missing until saved and closing never grants approval', async () => {
  const get = async () => [issue(4, 'closed')];
  assert.deepEqual(await trackProposal(key, async () => [], []), { state: 'missing', url: null });
  assert.equal((await trackProposal(key, get, [{ ...key, id: 40 }, { ...key, repo: 'team/b' }])).state, 'closed');
  assert.deepEqual(await trackProposal(key, get, [key]), { state: 'listed', url: 'https://github.com/team/app' });
});
