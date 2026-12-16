import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceIssues } from '../src/refill-queue.mjs';

const repo = 'team/app';
const parent = { number: 342, title: 'Draft tasks', body: null, created_at: '2026-12-15T01:00:00Z',
  head: { ref: 'feature', sha: 'a'.repeat(40), repo: { full_name: repo } } };
const child = { number: 345, title: 'Fix #343', body: 'Also #344', base: { ref: 'feature' },
  merged_at: '2026-12-15T02:00:00Z', updated_at: '2026-12-15T03:00:00Z', merge_commit_sha: parent.head.sha };

async function probe({ open = [parent], closed = [child], compare } = {}) {
  const board = { repo, repoPath: 'repos/' + repo, api: async (method, path) => {
    assert.equal(method, 'GET');
    if (path.includes('/issues?')) return [];
    if (path.includes('/compare/')) return compare;
    return path.includes('state=closed') ? closed : open;
  }};
  return (await sourceIssues({ board, mirror: { projects: [] } })).taken;
}

test('retain child issues until release, abandonment or a change of ancestry', async () => {
  assert.deepEqual(await probe(), [343, 344]);
  assert.deepEqual(await probe({ open: [] }), []);
  assert.deepEqual(await probe({ closed: [{ ...child, merged_at: null }] }), []);
  assert.deepEqual(await probe({ closed: [{ ...child, base: { ref: 'main' } }] }), []);
  assert.deepEqual(await probe({ closed: [{ ...child, merged_at: '2026-12-14T00:00:00Z' }] }), [343, 344]);
  const open = [{ ...parent, head: { ...parent.head, sha: 'b'.repeat(40) } }];
  assert.deepEqual(await probe({ open, compare: { status: 'ahead', merge_base_commit: { sha: child.merge_commit_sha } } }), [343, 344]);
  assert.deepEqual(await probe({ open, compare: { status: 'diverged' } }), []);
  await assert.rejects(probe({ open }), /ancestry/);
});

test('ignore fork branch name collisions and stop on unstable merge history', async () => {
  const fork = { ...parent, head: { ...parent.head, repo: { full_name: 'someone/app' } } };
  assert.deepEqual(await probe({ open: [fork] }), []);
  await assert.rejects(probe({ closed: [child, child] }), /Unstable/);
  await assert.rejects(probe({ closed: [{ ...child, merge_commit_sha: null }] }), /SHA/);
});

test('distinguish missing data from other repositories and ignore foreign issue links', async () => {
  await assert.rejects(probe({ open: [{ ...parent, head: null }] }), /Invalid PR snapshot/);
  await assert.rejects(probe({ open: [{ ...parent, head: { ...parent.head, repo: null } }] }), /Invalid PR snapshot/);
  const body = 'other/app#777 https://github.com/other/app/issues/78 TEAM/App#344 https://github.com/team/app/issues/99';
  assert.deepEqual(await probe({ closed: [{ ...child, body }] }), [343, 344, 99]);
});

test('large closed histories switch to branch filters and discard incomplete shared pages', async () => {
  const open = ['feature', 'feature/2', 'three', 'four'].map((ref, i) =>
    ({ ...parent, number: 400 + i, head: { ...parent.head, ref } }));
  const calls = [];
  const board = { repo, repoPath: 'repos/' + repo, api: async (method, path) => {
    assert.equal(method, 'GET');
    calls.push(path);
    if (path.includes('/issues?')) return [];
    if (path.includes('state=open')) return open;
    const query = new URLSearchParams(path.split('?')[1]);
    if (query.has('base')) return query.get('base') === 'feature' ? [child] : [];
    const offset = Number(query.get('page')) * 100;
    return Array.from({ length: 100 }, (_, i) => ({ ...child, number: offset + i, title: 'Refs #9' }));
  }};
  const { taken } = await sourceIssues({ board, mirror: { projects: [] } });
  assert.deepEqual(taken, [343, 344]);
  assert.equal(calls.length, 9);
  assert.ok(calls.some(p => p.endsWith('base=feature%2F2')));
});
