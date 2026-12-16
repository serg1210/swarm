// The GitHub board's handling of rejected submissions, against an in-memory stand-in for the
// REST API: who can close a submission, when its task is offered again, and when it is parked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { GitHubBoard } from '../src/board/github.mjs';
import { fingerprint, signDoc } from '../src/identity.mjs';
import { withdrawIfRejected } from '../src/merge.mjs';
import { openTasks } from '../src/worker.mjs';
import { setProgressSink } from '../src/util.mjs';
import { tallyReviews } from '../src/review.mjs';
import { readLedger } from '../src/receipt.mjs';
import { receiptPath } from '../src/project.mjs';
import { leaderboard } from '../src/ledger.mjs';
import { routeProject } from '../site/route-project.mjs';
import { taskLink } from '../site/target-links.mjs';

setProgressSink(() => {}); // the pass reports each closure; keep that out of the test output

function identity(handle) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { handle, publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
}

const task = { id: 'x', ref: 'core/x', title: 'T', body: 'B', paths: ['src/**'], verify: [], status: 'ready' };
const project = { id: 'core', verify: [], replication: 1, claimTtlMinutes: 90, review: { quorum: 1, maxRejections: 2 }, tasks: [task] };

/** One fake repository. `as(identity, association, canPush)` is a board acting as that account. */
function fakeGitHub() {
  const gh = { issues: [], comments: new Map(), pulls: [], next: 1, clock: Date.now() - 30 * 60_000 };
  const add = (title, association, extra = {}) => {
    const n = { number: gh.next++, title, author_association: association, user: { login: association, type: 'User' }, html_url: 'issue', state: 'open', ...extra };
    gh.issues.push(n);
    gh.comments.set(n.number, []);
    return n;
  };
  const api = (association, canPush, login = association) => async (method, endpoint, body) => {
    let m;
    if (endpoint === 'repos/o/r') return { permissions: { push: canPush } };
    if (method === 'GET' && endpoint.startsWith('repos/o/r/issues?')) return gh.issues.filter((i) => i.state === 'open').map((i) => ({ ...i, comments: gh.comments.get(i.number).length }));
    if ((m = /^repos\/o\/r\/issues\/(\d+)\/comments/.exec(endpoint))) {
      const list = gh.comments.get(Number(m[1]));
      if (method === 'GET') return list;
      const comment = { id: gh.next++, body: body.body, created_at: new Date((gh.clock += 60_000)).toISOString(), author_association: association, user: { login, type: 'User' }, html_url: 'comment' };
      comment.updated_at = comment.created_at;
      list.push(comment);
      return comment;
    }
    if (method === 'GET' && endpoint.startsWith('repos/o/r/pulls?')) return gh.pulls.filter((p) => p.state === (/state=closed/.test(endpoint) ? 'closed' : 'open'));
    if (method === 'GET' && (m = /^repos\/o\/r\/pulls\/(\d+)$/.exec(endpoint))) return gh.pulls.find((p) => p.number === Number(m[1]));
    if (method === 'PATCH' && (m = /^repos\/o\/r\/pulls\/(\d+)$/.exec(endpoint))) {
      const pr = gh.pulls.find((p) => p.number === Number(m[1]));
      pr.state = body.state;
      gh.issues.find((i) => i.number === pr.number).state = body.state;
      return pr;
    }
    throw new Error(`unexpected ${method} ${endpoint}`);
  };
  add('[swarm] core/x: T', 'OWNER');
  return {
    gh,
    as(id, association, canPush, login) {
      const board = new GitHubBoard({ repo: 'o/r', mirror: { projects: [project], branch: 'main', dir: '/nonexistent' }, identity: id });
      board.api = api(association, canPush, login);
      return board;
    },
    /** What a worker's submission looks like: a pull request from a fork, with a signed receipt. */
    submit(worker, work, login = 'w') {
      const n = add('[swarm] core/x: T', 'NONE', { pull_request: {} });
      gh.pulls.push({ number: n.number, html_url: 'pr', state: 'open', title: n.title, body: `<!-- swarm:worker ${worker.id} -->`, head: { sha: `${work}-receipt`, ref: 'swarm/core/x/w', repo: { full_name: 'fork/r' } }, user: { login }, created_at: new Date((gh.clock += 60_000)).toISOString() });
      return signDoc({ v: 1, kind: 'receipt', project: 'core', task: 'x', work }, worker);
    },
  };
}

const review = (receipt, verdict, by) => signDoc({ v: 1, kind: 'review', work: receipt.work, verdict, notes: 'n', agent: { runner: 'mock', model: 'm' }, ts: new Date().toISOString() }, by);
const state = async (board) => openTasks([project], '/nonexistent', await board.claims([project]), { unpublished: board.unpublished, rejected: board.rejected })[0].state;

test('github: only a rejection from an account with push access closes a submission', async () => {
  const [maintainer, worker, stranger] = ['m', 'w', 's'].map(identity);
  const hub = fakeGitHub();
  const m = hub.as(maintainer, 'OWNER', true);
  const s = hub.as(stranger, 'NONE', false);
  assert.ok(await hub.as(worker, 'NONE', false).claim({ project, task }));
  const receipt = hub.submit(worker, 'w1');
  const [sub] = await m.submissions();

  // A stranger signs a rejection, and forges the markers a maintainer would write. Nothing closes.
  await s.postReview(sub, review(receipt, 'reject', stranger));
  assert.deepEqual(await withdrawIfRejected({ board: m }, sub, { receipt, project }), { withdrawn: false });
  assert.equal(await s.withdraw(sub), null);
  await assert.rejects(s.reopen(task), /needs push access/);
  assert.equal(hub.gh.pulls[0].state, 'open');
  assert.equal(await state(m), 'claimed');

  // The maintainer's own rejection closes it, and the task is open at once: the submitter's
  // claim, still inside its 90 minutes, does not hold it.
  await m.postReview(sub, review(receipt, 'reject', maintainer));
  const out = await withdrawIfRejected({ board: m }, sub, { receipt, project });
  assert.deepEqual(out, { withdrawn: true, rejections: 1, stuck: false });
  assert.equal(hub.gh.pulls[0].state, 'closed');
  assert.equal(await state(m), 'open');
  // The maintainer's review notes reach the next worker; the stranger's do not.
  assert.deepEqual(m.hints('core/x'), { failures: { review: 1 }, review: 'n' });

  // Withdrawing the same work again is not a second rejection.
  assert.equal((await m.withdraw(sub, { worker: worker.id, work: 'w1' })).rejections, 1);
});

test('github: a submission closed by hand frees its task for others; a stranger cannot fake that', async () => {
  const [maintainer, worker, other] = ['m', 'w', 'o'].map(identity);
  const hub = fakeGitHub();
  const m = hub.as(maintainer, 'OWNER', true);
  const w = hub.as(worker, 'NONE', false, 'w');
  assert.ok(await w.claim({ project, task }));

  // A stranger opens a pull request carrying the worker's id and closes it: the claim stands.
  hub.submit(worker, 'fake', 's');
  hub.gh.pulls[0].state = 'closed';
  assert.equal(await state(m), 'claimed');
  assert.equal(await hub.as(other, 'NONE', false, 'o').claim({ project, task }), null);

  // The worker's own submission, closed without merging, ends the claim it stood for.
  hub.submit(worker, 'w1');
  assert.equal(await state(m), 'claimed');
  hub.gh.pulls[1].state = 'closed';
  assert.equal(await state(m), 'open');

  // A merged pull request is not a rejection; its claim is left alone.
  hub.gh.pulls[1].merged_at = new Date().toISOString();
  assert.equal(await state(m), 'claimed');
  delete hub.gh.pulls[1].merged_at;

  // The worker may take the task again: a claim newer than the closed pull request holds.
  const again = await w.claim({ project, task });
  assert.ok(again);
  await w.release(again);

  // Another worker can now take the task, and a claim made after the close holds.
  assert.ok(await hub.as(other, 'NONE', false, 'o').claim({ project, task }));
  assert.equal(await state(m), 'claimed');
});

test('github: a task is parked at review.maxRejections and a maintainer reopens it', async () => {
  const [maintainer, worker] = ['m', 'w'].map(identity);
  const hub = fakeGitHub();
  const m = hub.as(maintainer, 'OWNER', true);
  let out;
  for (const work of ['w1', 'w2']) {
    const receipt = hub.submit(worker, work);
    const sub = (await m.submissions()).at(-1);
    await m.postReview(sub, review(receipt, 'reject', maintainer));
    out = await withdrawIfRejected({ board: m }, sub, { receipt, project });
  }
  assert.deepEqual(out, { withdrawn: true, rejections: 2, stuck: true });
  assert.equal(await state(m), 'stuck');
  await m.reopen(task);
  assert.equal(await state(m), 'open');
});

test('github: a maintainer rejecting their own submission closes it only where the project allows it', async () => {
  const maintainer = identity('m');
  const hub = fakeGitHub();
  const m = hub.as(maintainer, 'OWNER', true);
  const receipt = hub.submit(maintainer, 'm1');
  const [sub] = await m.submissions();
  await m.postReview(sub, review(receipt, 'reject', maintainer));
  const ctx = { board: m, identity: maintainer };
  assert.deepEqual(await withdrawIfRejected(ctx, sub, { receipt, project }), { withdrawn: false });
  const solo = { ...project, review: { ...project.review, ownerMayApprove: true } };
  // Someone else merging does not count the submitter's review of their own work.
  assert.deepEqual(await withdrawIfRejected({ board: m, identity: identity('other') }, sub, { receipt, project: solo }), { withdrawn: false });
  assert.equal((await withdrawIfRejected(ctx, sub, { receipt, project: solo })).withdrawn, true);
  assert.equal(hub.gh.pulls[0].state, 'closed');
});

test('github: pull requests that are not submissions are listed for the maintainer', async () => {
  const hub = fakeGitHub();
  hub.gh.pulls.push({ number: 99, html_url: 'release', state: 'open', title: 'Release plugin 9.9.9', body: '', head: { sha: 'r', ref: 'release', repo: { full_name: 'o/r' } }, user: { login: 'o' } });
  hub.submit(identity('w'), 'w1');
  assert.deepEqual(await hub.as(identity('m'), 'OWNER', true).otherPullRequests(), [{ number: 99, title: 'Release plugin 9.9.9', url: 'release' }]);
});

test('github: a submission that conflicts with main is closed without counting as a rejection', async () => {
  const [maintainer, worker] = ['m', 'w'].map(identity);
  const hub = fakeGitHub();
  const m = hub.as(maintainer, 'OWNER', true);
  const w = hub.as(worker, 'NONE', false, 'w');
  assert.ok(await w.claim({ project, task }));
  hub.submit(worker, 'w1');
  const [sub] = await m.submissions();
  const pr = hub.gh.pulls[0];

  // Unknown (still computing), mergeable, not GitHub's conflict state, a newer head than the one
  // read, or already closed: not a conflict.
  for (const [mergeable, mergeState, head, open] of [[null, 'unknown', sub.head, 'open'], [true, 'clean', sub.head, 'open'],
    [false, 'unknown', sub.head, 'open'], [false, 'dirty', 'newer', 'open'], [false, 'dirty', sub.head, 'closed']]) {
    Object.assign(pr, { mergeable, mergeable_state: mergeState, state: open, head: { ...pr.head, sha: head } });
    assert.equal(await m.conflicts(sub), false, `${mergeable} ${mergeState} ${head} ${open}`);
  }
  Object.assign(pr, { mergeable: false, mergeable_state: 'dirty', state: 'open', head: { ...pr.head, sha: sub.head } });
  assert.equal(await m.conflicts(sub), true);

  // A push between the check and the close leaves the newer work alone.
  pr.head = { ...pr.head, sha: 'pushed-since' };
  assert.equal(await m.retire(sub), false);
  assert.equal(pr.state, 'open');
  pr.head = { ...pr.head, sha: sub.head };

  // Without push access nothing is closed.
  assert.equal(await w.retire(sub), null);
  assert.equal(pr.state, 'open');
  assert.equal(await state(m), 'claimed');

  assert.deepEqual(await m.retire(sub), { where: 'pr' });
  assert.equal(pr.state, 'closed');
  assert.match(hub.gh.comments.get(pr.number).at(-1).body, /conflicts with `main`[\s\S]*not a rejection/);
  assert.equal(await state(m), 'open');
  assert.deepEqual(m.hints('core/x'), { failures: {} });
  assert.equal(m.rejected.get('core/x'), undefined);
  assert.equal(hub.gh.comments.get(1).filter((c) => /swarm:reject/.test(c.body)).length, 0, 'the task log records no rejection');
});

test('availability includes later pages of task logs, claims and open pull requests', async () => {
  const worker = identity('worker');
  const hub = fakeGitHub();
  const board = hub.as(worker, 'OWNER', true);
  await board.claim({ project, task });
  const log = hub.gh.comments.get(1);
  const noise = Array.from({ length: 100 }, (_, i) => ({ id: 101 + i, number: 101 + i, title: 'Unrelated' }));
  const api = board.api;
  board.api = async (method, endpoint) => {
    if (endpoint.includes('state=closed')) return [];
    if (!endpoint.includes('&page=2')) return noise;
    return api(method, endpoint);
  };
  const claims = await board.claims();
  assert.equal(claims.get(task.ref)[0].worker, worker.id);
  assert.equal(board.unpublished.has(task.ref), false);
  log.length = 0;
  hub.submit(worker, 'work');
  const submissions = await board.claims();
  assert.equal(submissions.get(task.ref)[0].submitted, true);
  assert.equal(await state(board), 'claimed');
  board.api = async () => noise;
  await assert.rejects(board.claims(), /incomplete or unstable/);
});

test('an external fork submission gets independent review and one receipt in its own repository', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'swarm-external-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const local = 'serg1210/swarm', external = 'o/r';
  const entries = [local, external].map(repo => ({ repo, project: project.id, available: true,
    tasks: [{ ref: task.ref, state: 'open' }] }));
  const target = routeProject(taskLink(external, task.ref), entries, 'codex');
  const hub = fakeGitHub();
  const worker = identity('contributor'), reviewer = identity('reviewer');
  const author = hub.as(worker, 'NONE', false, worker.handle);
  const maintainer = hub.as(reviewer, 'OWNER', true, reviewer.handle);
  assert.equal(author.repo, target.repo);
  assert.ok(await author.claim({ project, task }));
  assert.equal((await maintainer.claims()).get(target.ref)[0].worker, worker.id);
  const receipt = hub.submit(worker, 'external-work', worker.handle);
  const pr = hub.gh.pulls[0];
  pr.head.ref = author.branchFor(task);
  pr.html_url = 'https://github.com/' + external + '/pull/' + pr.number;
  const [sub] = await maintainer.submissions();
  assert.equal(sub.sameRepo, false);
  assert.equal(sub.taskRef, target.ref);
  assert.equal(sub.worker, worker.id);
  await author.postReview(sub, review(receipt, 'approve', worker));
  assert.equal(tallyReviews(await maintainer.reviews(sub), receipt).approvals, 0);
  await maintainer.postReview(sub, review(receipt, 'approve', reviewer));
  const tally = tallyReviews(await maintainer.reviews(sub), receipt);
  assert.deepEqual(tally.reviewers, [{ id: reviewer.id, verdict: 'approve' }]);

  // Simulate the merge endpoint applying the fork's signed receipt to the selected checkout.
  const calls = [];
  maintainer.api = async (method, endpoint, data) => {
    assert.equal(method, 'PUT');
    assert.deepEqual(data, { merge_method: 'merge', sha: sub.head });
    calls.push([method, endpoint]);
    assert.equal(endpoint, 'repos/' + target.repo + '/pulls/' + pr.number + '/merge');
    const file = path.join(root, target.repo, receiptPath(project.id, task.id, worker.id));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(receipt), { flag: 'wx' });
    return { merged: true };
  };
  assert.equal((await maintainer.merge(sub)).where, pr.html_url);
  assert.deepEqual(calls, [['PUT', 'repos/o/r/pulls/' + pr.number + '/merge']]);
  const ledger = leaderboard(readLedger(path.join(root, external)));
  assert.equal(ledger.totals.tasks, 1);
  assert.equal(ledger.recent[0].worker, worker.id);
  assert.equal(ledger.recent[0].task, target.ref);
  assert.deepEqual(readLedger(path.join(root, local)), []);
});

test('GitHub merge is pinned, verifies the response, and separates CI from review', async () => {
  const board = new GitHubBoard({ repo: 'o/r' });
  const sub = { id: 241, head: 'abc', url: 'https://github.com/o/r/pull/241' };
  let result = { merged: false }, sha = 'abc', conclusion = 'failure', merged = false;
  board.api = async (method, url, body) => {
    if (method === 'PUT') {
      assert.deepEqual(body, { merge_method: 'merge', sha: sub.head });
      if (result instanceof Error) throw result;
      return result;
    }
    if (url.endsWith('/pulls/241')) return { state: 'open', head: { sha }, merged };
    if (url.endsWith('/abc/status')) return { statuses: [{ context: 'swarm-review', state: 'pending' }] };
    if (url.includes('/abc/check-runs')) return { check_runs: [{ name: 'verify', status: 'completed', conclusion }] };
    throw new Error('Unexpected request');
  };
  assert.deepEqual(await board.merge(sub), { merged: false, reason: 'GitHub verification did not pass.' });
  result = new Error('gh api failed\nHTTP 405');
  conclusion = 'success';
  assert.deepEqual(await board.merge(sub), { merged: false, reason: 'Waiting for the GitHub review check.', waiting: true });
  sha = 'different';
  assert.match((await board.merge(sub)).reason, /changed/);
  sha = 'abc';
  result = new Error('connection reset');
  merged = true;
  assert.deepEqual(await board.merge(sub), { merged: true, where: sub.url });
  merged = false;
  result = { merged: true };
  assert.equal((await board.merge(sub)).merged, true);
  board.api = async () => { throw Error('raw details'); };
  assert.deepEqual(await board.merge(sub), { merged: false, reason: 'Could not confirm the merge with GitHub.' });
});

test('an old task gets its missing protocol link in the signed claim, once and without extra writes', async () => {
  const { protocolUrl } = await import('../src/protocol.mjs');
  const { parseMarker } = await import('../src/board/github.mjs');
  const hub = fakeGitHub();
  const worker = identity('guest');
  const board = hub.as(worker, 'NONE', false);
  await board.claims();
  const comments = hub.gh.comments.get(1);
  assert.equal(comments.length, 0);
  const first = await board.claim({ project, task });
  assert.equal(first.commentId, comments[0].id);
  assert.equal(comments.length, 1);
  assert.ok(comments[0].body.includes(protocolUrl));
  assert.equal(parseMarker(comments[0].body, task.ref).kind, 'claim');
  await board.release(first);
  const second = await hub.as(worker, 'NONE', false).claim({ project, task });
  assert.ok(second);
  assert.equal(comments.length, 3);
  assert.equal(comments.filter(row => row.body.includes(protocolUrl)).length, 1);
  assert.equal(hub.gh.issues.length, 1);
  const linked = fakeGitHub();
  linked.gh.issues[0].body = protocolUrl;
  await linked.as(worker, 'NONE', false).claim({ project, task });
  assert.ok(!linked.gh.comments.get(1)[0].body.includes(protocolUrl));
});

test('direct PR #363 appearing after claim holds publication without releasing the signed claim', async () => {
  const hub = fakeGitHub(), board = hub.as(identity('worker'), 'OWNER', true);
  const linked = { ...task, sourceIssue: 'https://github.com/O/R/issues/340/' };
  const claim = await board.claim({ project, task: linked });
  assert.ok(claim);
  const comments = hub.gh.comments.get(claim.issue.number);
  const before = comments.length;
  hub.gh.pulls.push({number:363, state:'open', title:'Render actual scoped task contract and retry budgets (#340)', body:null});
  const api = board.api;
  board.api = async (method, endpoint, ...args) => {
    assert.equal(method,'GET');
    assert.match(endpoint,/\/pulls\?state=open/);
    return api(method,endpoint,...args);
  };
  await assert.rejects(board.submit({claim,project,task:linked}), /#363.*#340/);
  assert.equal(comments.length,before);
});

test('check direct PR links before claiming, scoped to open work and this repository', async () => {
  const linked = {...task,sourceIssue:'https://github.com/o/r/issues/340'};
  for (const [body, expected, state = 'open'] of [
    ['- Fixes #340',false],['This fixes #340',false],['Fixes #123, see #340 for context',true],
    ['Refs #340.',false],['Fixes O/R#340',false],['Closes https://github.com/o/r/issues/340#issuecomment-12',false],['See #340 for context',true],
    ['other/r#340',true],['https://github.com/other/r/issues/340',true],
    ['Refs #3400',true],['Refs #340',true,'closed'],['Unrelated',true],
  ]) {
    const hub = fakeGitHub(), board = hub.as(identity('worker'),'OWNER',true);
    hub.gh.pulls.push({number:363,state,title:'A direct change',body});
    const claim = await board.claim({project,task:linked});
    assert.equal(Boolean(claim),expected,body);
    if (!expected) assert.equal(hub.gh.comments.get(1).length,0);
  }
});

test('other task referencing same issue and incomplete reads prevent auto replay', async () => {
  const hub = fakeGitHub(), board = hub.as(identity('worker'), 'OWNER', true);
  const linked = { ...task, sourceIssue: 'https://github.com/o/r/issues/340' };
  hub.gh.pulls.push({ number: 365, state: 'open', title: '[swarm] core/x: change', body: 'Closes #340' });
  hub.gh.pulls.push({number: 364, state: 'open', title: '[swarm] core/other: change', body: 'Resolves #340'});
  await assert.rejects(board.submit({project,task:linked}), { code: 'SWARM_DIRECT_OVERLAP', message: /#364/ });
  board.api = async () => { throw Error('missing page'); };
  await assert.rejects(board.submit({project,task:linked}), { code: 'SWARM_DIRECT_OVERLAP', message: /missing page/ });
});
