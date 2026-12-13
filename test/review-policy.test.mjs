import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { signDoc, fingerprint } from '../src/identity.mjs';
import { policyFor, decide, receiptFor } from '../scripts/review-policy.mjs';
import { publish, targets } from '../scripts/review-status.mjs';

const head = 'a'.repeat(40);
const work = 'b'.repeat(40);
const blobId = 'c'.repeat(40);
const user = id => ({ id, type: 'User', login: 'u' + id });
const pr = { number: 8, title: 'ordinary change', state: 'open', user: user(1), changed_files: 1,
  base: { ref: 'main', sha: 'd'.repeat(40), repo: { owner: user(1), html_url: 'https://github.com/o/r' } }, head: { sha: head } };
const opinion = (id, state = 'APPROVED', commit_id = head) => ({
  user: user(id), state, commit_id, author_association: 'COLLABORATOR',
});
const posted = { created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
const command = (id = 1, verdict = 'approve', sha = head) => ({ ...posted, user: user(id), body: 'Swarm ' + verdict + ' ' + sha });
const review = (opts = {}) => decide({ pr, owner: 1, trusted: new Set([2, 3]), policy: { need: 1, allowOwner: true },
  comments: [], reviews: [], ...opts });
const sensitive = { need: 2, allowOwner: true };

function key() {
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { publicKey, id: fingerprint(publicKey), privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
}
const submitter = key(), other = key();
const receipt = signDoc({ v: 1, kind: 'receipt', project: 'core', task: 't', work }, submitter);
function vote(id, identity, changes = {}) {
  const doc = signDoc({ v: 1, kind: 'review', project: 'core', task: 't', work, submitter: submitter.id,
    verdict: 'approve', ...changes }, identity);
  return { ...posted, user: user(id), body: '<!-- swarm:review -->\n\n<details><summary>Signed review</summary>\n\n```json\n' +
    JSON.stringify(doc) + '\n```\n</details>' };
}

test('owner approval is explicit and expires with the head, even for routine work', () => {
  for (const comments of [[], [command(2)], [command(1, 'approve', work)], [{ ...command(), body: 'LGTM' }]]) {
    assert.equal(review({ comments }).state, 'pending');
  }
  assert.deepEqual(review({ comments: [command()] }), { state: 'success', description: 'Owner-approved (1/1)' });
  assert.equal(review({ comments: [command()], policy: { need: 1, allowOwner: false } }).state, 'pending');
  assert.equal(review({ comments: [command(), command(1, 'reject')] }).state, 'failure');
});

test('contributors need another account even with a trusted role or multiple keys', () => {
  const p = { ...pr, user: user(2) };
  assert.equal(review({ pr: p, receipt, comments: [vote(2, other), command(2)], reviews: [opinion(2), opinion(9)] }).state, 'pending');
  assert.match(review({ pr: p, reviews: [opinion(1)] }).description, /^Independently reviewed/);
  assert.equal(review({ pr: p, policy: sensitive, comments: [command()], reviews: [opinion(1)] }).state, 'pending');
  assert.equal(review({ pr: p, policy: sensitive, comments: [command()], reviews: [opinion(3)] }).state, 'success');
});

test('sensitive paths need a second account even when the owner uses multiple keys', () => {
  const base = { receipt, policy: sensitive, comments: [command(), vote(1, submitter), vote(1, other)] };
  assert.equal(review(base).state, 'pending');
  assert.equal(review({ ...base, comments: [vote(1, other), vote(2, other)] }).state, 'pending');
  assert.equal(review({ ...base, comments: [vote(1, submitter), vote(2, submitter)] }).state, 'pending');
  assert.match(review({ ...base, reviews: [opinion(2)] }).description, /^Owner-approved \+ independent review/);
  assert.equal(review({ ...base, reviews: [opinion(2), opinion(3, 'CHANGES_REQUESTED')] }).state, 'failure');
  assert.equal(review({ ...base, reviews: [opinion(2), opinion(2, 'DISMISSED')] }).state, 'pending');
  assert.equal(review({ ...base, reviews: [opinion(2, 'APPROVED', work)] }).state, 'pending');
});

test('only verified Swarm comments for the correct submission count', () => {
  const signed = vote(1, submitter);
  assert.equal(review({ receipt, comments: [signed] }).state, 'success');
  for (const c of [vote(1, other, { work: head }), vote(1, other, { task: 'x' }), vote(1, other, { submitter: other.id }),
    { ...signed, body: signed.body.replace('approve', 'reject') }, vote(9, other)]) {
    assert.equal(review({ receipt, comments: [c] }).state, 'pending');
  }
  assert.equal(review({ receipt, comments: [signed, vote(2, other, { verdict: 'reject' })] }).state, 'failure');
  assert.equal(review({ comments: [signed] }).state, 'pending');
});

test('the head must add a signed receipt for its only parent, with no other changes', () => {
  const file = { filename: '.swarm/receipts/core/t/' + submitter.id + '.json', status: 'added', sha: blobId };
  const commit = { sha: head, parents: [{ sha: work }], files: [file] };
  const blob = { encoding: 'base64', sha: blobId, content: Buffer.from(JSON.stringify(receipt)).toString('base64') };
  assert.equal(receiptFor(head, commit, blob).work, work);
  for (const changes of [{ files: [file, file] }, { parents: [{ sha: head }] }, { parents: [] }, { sha: work }]) {
    assert.throws(() => receiptFor(head, { ...commit, ...changes }, blob));
  }
  assert.throws(() => receiptFor(head, commit, { ...blob, sha: work }));
});

test('policy covers old and new paths, release copies, automation and both project manifests', () => {
  const load = id => JSON.parse(fs.readFileSync(new URL('../.swarm/projects/' + id + '/project.json', import.meta.url)));
  const projects = { core: load('core'), gtm: load('gtm') };
  assert.equal(policyFor([{ filename: 'README.md' }], projects).need, 1);
  for (const previous_filename of ['src/board/github.mjs', '.swarm/projects/gtm/project.json', 'src/verify.mjs',
    'scripts/review-status.mjs', '.github/workflows/a.yml', 'plugin/skills/swarm/scripts/swarm/src/merge.mjs']) {
    assert.equal(policyFor([{ filename: 'docs/file', previous_filename }], projects).need, 2);
  }
});

test('PR statuses are attached to the head after pagination and a fresh permission check', async () => {
  const writes = [];
  const api = async (route, body) => {
    if (body) { writes.push({ route, body }); return; }
    if (route === 'pulls/8') return pr;
    if (route.startsWith('pulls/8/files?')) return [{ filename: 'src/merge.mjs' }];
    if (route.startsWith('issues/8/comments?')) return [command()];
    if (route.startsWith('pulls/8/reviews?')) return route.endsWith('page=1') ? Array(100).fill(opinion(9)) : [opinion(2)];
    if (route === 'collaborators/u2/permission') return { user: user(2), permission: 'write' };
    if (route === 'collaborators/u9/permission') return { user: user(9), permission: 'read' };
    throw new Error(route);
  };
  assert.equal((await publish(8, api)).state, 'success');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].route, 'statuses/' + head);
  assert.equal(writes[0].body.context, 'swarm-review');
  const incomplete = (route, body) => route.startsWith('pulls/8/files?') ? [] : api(route, body);
  await assert.rejects(publish(8, incomplete), /Incomplete/);
  assert.equal(writes.at(-1).body.state, 'error');
  let reads = 0;
  await publish(8, (route, body) => route === 'pulls/8' && ++reads > 1 ? { ...pr, head: { sha: work } } : api(route, body));
  assert.equal(writes.length, 2);
});

test('issue comments stay out of the gate, fork notifications and policy updates refresh open PRs', async () => {
  assert.deepEqual(await targets({ issue: { number: 120 } }), []);
  assert.deepEqual(await targets({ issue: { number: 8, pull_request: {} } }), [8]);
  assert.deepEqual(await targets({ workflow_run: { pull_requests: [pr] } }), [8]);
  for (const event of [{}, { workflow_run: { pull_requests: [] } }]) {
    assert.deepEqual(await targets(event, async () => [pr]), [8]);
  }
});

test('a real-shaped owner submission accepts a signed decision and rejects a renamed ordinary PR', async () => {
  const file = { filename: '.swarm/receipts/core/t/' + submitter.id + '.json', status: 'added', sha: blobId };
  const task = { ...pr, commits: 2, changed_files: 2, title: '[swarm] core/t: Test' };
  const writes = [];
  const api = async (route, body) => {
    if (body) { writes.push(body); return; }
    if (route === 'pulls/8') return task;
    if (route.startsWith('pulls/8/files?')) return [{ filename: 'src/lint.mjs' }, file];
    if (route.startsWith('issues/8/comments?')) return [vote(1, submitter)];
    if (route.startsWith('pulls/8/reviews?')) return [];
    if (route === 'commits/' + head) return { sha: head, parents: [{ sha: work }], files: [file] };
    if (route === 'git/blobs/' + blobId) return { encoding: 'base64', sha: blobId, content: Buffer.from(JSON.stringify(receipt)).toString('base64') };
    throw new Error(route);
  };
  assert.equal((await publish(8, api)).state, 'success');
  task.title = 'no longer marked as a submission';
  await assert.rejects(publish(8, api), /verified Swarm submission/);
  assert.equal(writes.at(-1).state, 'error');
});

test('edited owner and signed comments cannot supply approvals', () => {
  for (const original of [command(), vote(1, submitter)]) {
    for (const updated_at of [undefined, '2026-01-02T00:00:00Z']) {
      assert.equal(review({ receipt, comments: [{ ...original, updated_at }] }).state, 'pending');
    }
  }
});

test('JSON in reviewer notes cannot hide a rejection from the GitHub board', async () => {
  const { GitHubBoard } = await import('../src/board/github.mjs');
  const board = new GitHubBoard({ repo: 'o/r', identity: other });
  const comments = [command()];
  board.api = async (_method, _route, { body }) => comments.push({ ...posted, user: user(2), body });
  await board.postReview({ id: 8 }, signDoc({
    v: 1, kind: 'review', work, task: 't', project: 'core', submitter: submitter.id,
    verdict: 'reject', agent: { runner: 'mock', model: 'test' }, notes: 'Example\n```json\n{}\n```',
  }, other));
  assert.equal(review({ receipt, comments }).state, 'failure');
});

const launchOwner = 18102652;
const launchRepo = { id: 1461940868, owner: user(launchOwner), html_url: 'https://github.com/serg1210/swarm' };
const launch = {
  ...pr, number: 166, id: 5798325937, draft: false, user: user(launchOwner),
  head: { repo: launchRepo, ref: 'feat/launch-contribution-flow', sha: 'cac06fb02b0508e380f57a2fa0e76fd120263f08' },
  base: { ...pr.base, repo: launchRepo },
};
const approveLaunch = command(launchOwner, 'approve', launch.head.sha);
const exception = (opts = {}) => review({ owner: launchOwner, policy: sensitive, pr: launch, comments: [approveLaunch], ...opts });

test('only the explicit owner decision on the one #166 revision qualifies', () => {
  assert.deepEqual(exception(), { state: 'success', description: 'Owner-approved (1/1) under the one-time #166 exception' });
  for (const comments of [[], [command(launchOwner, 'approve', 'af94c2d336c6249692e9fef27190cde628cc6522')],
    [command(2, 'approve', launch.head.sha)], [{ ...approveLaunch, updated_at: '2026-12-13T00:00:00Z' }]]) {
    assert.equal(exception({ comments }).state, 'pending');
  }
  assert.equal(exception({ receipt, comments: [vote(launchOwner, submitter)] }).state, 'pending');
  assert.equal(exception({ policy: { need: 3, allowOwner: true } }).state, 'pending');
  assert.equal(exception({ policy: { need: 2, allowOwner: false } }).state, 'pending');
  assert.equal(exception({ comments: [approveLaunch, command(launchOwner, 'reject', launch.head.sha)] }).state, 'failure');
  assert.equal(exception({ reviews: [opinion(2, 'CHANGES_REQUESTED', launch.head.sha)] }).state, 'failure');
  assert.match(exception({ reviews: [opinion(2, 'APPROVED', launch.head.sha)] }).description, /independent review \(2\/2\)/);
});

test('approval cannot transfer to another author, repository, branch, PR or head, even with a fresh vote', () => {
  for (const patch of [
    { number: 167 }, { id: launch.id + 1 }, { state: 'closed' }, { draft: true }, { user: user(2) },
    { base: { ...launch.base, ref: 'other' } }, { base: { ...launch.base, repo: { ...launchRepo, id: 88 } } },
    { head: { ...launch.head, ref: 'other' } }, { head: { ...launch.head, repo: { ...launchRepo, id: 88 } } },
    { head: { ...launch.head, sha: work } },
  ]) {
    const changed = { ...launch, ...patch };
    const comments = [command(launchOwner, 'approve', changed.head.sha)];
    assert.equal(exception({ pr: changed, comments }).state, 'pending', JSON.stringify(patch));
  }
});

test('the exception only evaluates swarm-review, leaving verify to GitHub CI', async () => {
  const writes = [];
  const api = async (route, body) => {
    if (body) { writes.push({ route, body }); return; }
    if (route === 'pulls/166') return launch;
    if (route.startsWith('pulls/166/files?')) return [{ filename: 'src/cli.mjs' }];
    if (route.startsWith('issues/166/comments?')) return [approveLaunch];
    if (route.startsWith('pulls/166/reviews?')) return [];
    throw Error(route);
  };
  assert.equal((await publish(166, api)).state, 'success');
  assert.deepEqual(writes.map(w => [w.route, w.body.context]), [['statuses/' + launch.head.sha, 'swarm-review']]);
});
