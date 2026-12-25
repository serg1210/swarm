import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { signDoc, fingerprint } from '../src/identity.mjs';
import { policyFor, decide, receiptFor } from '../src/review-policy.mjs';
import { publish, targets } from '../src/review-status.mjs';

const head = 'a'.repeat(40);
const work = 'b'.repeat(40);
const blobId = 'c'.repeat(40);
const user = id => ({ id, type: 'User', login: 'u' + id });
const pr = { number: 8, title: 'ordinary change', state: 'open', user: user(1), changed_files: 1,
  base: { ref: 'main', sha: 'd'.repeat(40), repo: { owner: user(1), html_url: 'https://github.com/o/r', default_branch: 'main' } }, head: { sha: head } };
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
    'scripts/review-status.mjs', 'src/review-status.mjs', 'src/review-policy.mjs', '.github/workflows/a.yml', 'plugin/skills/swarm/scripts/swarm/src/merge.mjs']) {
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

test('issue comments stay out of the gate, policy updates refresh open PRs, a run with no head match refreshes none', async () => {
  assert.deepEqual(await targets({ issue: { number: 120 } }), []);
  assert.deepEqual(await targets({ issue: { number: 8, pull_request: {} } }), [8]);
  assert.deepEqual(await targets({ workflow_run: { pull_requests: [pr] } }), [8]);
  assert.deepEqual(await targets({}, async () => [pr]), [8]);
  for (const event of [{ workflow_run: { pull_requests: [] } }, { workflow_run: { event: 'workflow_dispatch', pull_requests: [] } }]) {
    assert.deepEqual(await targets(event, async () => [pr]), []);
  }
});

test('a fork notification refreshes only the PR at its head, never every open PR', async () => {
  const other = { ...pr, number: 9, head: { sha: 'e'.repeat(40) } };
  const open = async () => [pr, other];
  for (const event of ['pull_request', 'pull_request_review', 'pull_request_review_comment', undefined]) {
    assert.deepEqual(await targets({ workflow_run: { event, pull_requests: [], head_sha: other.head.sha } }, open), [9]);
    assert.deepEqual(await targets({ workflow_run: { event, pull_requests: [], head_sha: 'c'.repeat(40) } }, open), []);
    assert.deepEqual(await targets({ workflow_run: { event, pull_requests: [], head_sha: 'not a sha' } }, open), []);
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

test('with ownerAgentReview, an agent review recorded by the owner stands in for the second account on the owner\'s own change', () => {
  const agentPolicy = { ...sensitive, ownerAgent: true };
  const agent = (verdict = 'approve', sha = head, id = 1) => ({ ...posted, user: user(id), body: `Swarm agent ${verdict} ${sha}` });
  assert.deepEqual(review({ policy: agentPolicy, comments: [command(), agent()] }), { state: 'success', description: 'Owner-approved + agent review (2/2)' });
  // Never alone, never on a stale head, never from another account, never without the project opting in.
  assert.equal(review({ policy: agentPolicy, comments: [agent()] }).state, 'pending');
  assert.equal(review({ policy: agentPolicy, comments: [command(), agent('approve', work)] }).state, 'pending');
  assert.equal(review({ policy: agentPolicy, comments: [command(), agent('approve', head, 2)] }).state, 'pending');
  assert.equal(review({ policy: sensitive, comments: [command(), agent()] }).state, 'pending');
  assert.equal(review({ policy: agentPolicy, comments: [command(), { ...agent(), updated_at: '2026-01-02T00:00:00Z' }] }).state, 'pending', 'edited comments never count');
  // At most one approval, and never for a contributor's change.
  assert.equal(review({ policy: { ...agentPolicy, need: 3 }, comments: [command(), agent()] }).state, 'pending');
  assert.match(review({ policy: { ...agentPolicy, need: 3 }, comments: [command(), agent()] }).description, /\(2\/3\) - independent approval needed$/);
  assert.equal(review({ pr: { ...pr, user: user(2) }, policy: agentPolicy, comments: [command(), agent()] }).state, 'pending');
  // An agent's rejection blocks, even after an approval.
  assert.equal(review({ policy: agentPolicy, comments: [command(), agent(), agent('reject')] }).state, 'failure');
  assert.match(review({ policy: agentPolicy, comments: [command()] }).description, /agent review needed/);
});

test('core opts in to ownerAgentReview; projects without ownerMayApprove cannot', async () => {
  const { ownerAgentReview } = await import('../src/quorum.mjs');
  const core = JSON.parse(fs.readFileSync(new URL('../.swarm/projects/core/project.json', import.meta.url), 'utf8'));
  assert.equal(ownerAgentReview(core), true);
  assert.equal(ownerAgentReview({ review: { ownerAgentReview: true } }), false);
  assert.equal(policyFor([{ filename: 'src/cli.mjs' }], { core, gtm: core }).ownerAgent, true);
});

test('any repository: files are judged by the projects that own them, and unowned files by core or by every project', () => {
  const tier = { quorum: 1, ownerMayApprove: true, ownerAgentReview: true, tiers: [{ paths: ['.github/**'], quorum: 2 }] };
  // One project under any name judges every file.
  const demo = { demo: { paths: ['src/**'], review: tier } };
  assert.deepEqual(policyFor([{ filename: 'README.md' }], demo), { need: 1, allowOwner: true, ownerAgent: true });
  assert.equal(policyFor([{ filename: '.github/workflows/ci.yml' }], demo).need, 2);
  // Two projects and no core: an unowned file takes the strictest quorum and needs every project to relax a rule.
  const split = { web: { paths: ['web/**'], review: tier }, api: { paths: ['api/**'], review: { quorum: 3 } } };
  assert.deepEqual(policyFor([{ filename: 'web/a.js' }], split), { need: 1, allowOwner: true, ownerAgent: true });
  assert.deepEqual(policyFor([{ filename: 'api/a.js' }], split), { need: 3, allowOwner: false, ownerAgent: false });
  assert.deepEqual(policyFor([{ filename: 'README.md' }], split), { need: 3, allowOwner: false, ownerAgent: false });
  assert.deepEqual(policyFor([{ filename: '.swarm/receipts/web/t/k.json' }], split), { need: 1, allowOwner: true, ownerAgent: true });
  // With a core project, core judges what nobody owns. A project without paths owns everything.
  const withCore = { core: { paths: ['src/**'], review: tier }, docs: { paths: ['docs/**'], review: { quorum: 1 } } };
  assert.deepEqual(policyFor([{ filename: '.github/workflows/ci.yml' }], withCore), { need: 2, allowOwner: true, ownerAgent: true });
  assert.equal(policyFor([{ filename: 'docs/a.md' }], withCore).allowOwner, false);
  assert.equal(policyFor([{ filename: 'x' }], { a: { review: { quorum: 2 } }, core: { paths: ['src/**'] } }).need, 2);
  assert.throws(() => policyFor([{ filename: 'x' }], {}), /Invalid quorum/);
  // A receipt directory that is no project, or is named like an object's own machinery, owns nothing.
  for (const dir of ['nope', '__proto__', 'constructor', 'toString']) {
    assert.deepEqual(policyFor([{ filename: '.swarm/receipts/' + dir + '/t/k.json' }], split), { need: 3, allowOwner: false, ownerAgent: false });
    assert.deepEqual(policyFor([{ filename: '.swarm/receipts/' + dir + '/t/k.json' }], withCore), { need: 1, allowOwner: true, ownerAgent: true });
  }
  // Two projects over the same file both judge it.
  const overlap = { a: { paths: ['lib/**'], review: tier }, b: { paths: ['lib/x/**'], review: { quorum: 3 } } };
  assert.deepEqual(policyFor([{ filename: 'lib/x/a.js' }], overlap), { need: 3, allowOwner: false, ownerAgent: false });
  assert.deepEqual(policyFor([{ filename: 'lib/a.js' }], overlap), { need: 1, allowOwner: true, ownerAgent: true });
  // A project with no paths judges every file, and core still judges what no paths name.
  const whole = { core: { paths: ['src/**'], review: tier }, extra: { review: { quorum: 1 } } };
  assert.deepEqual(policyFor([{ filename: '.github/workflows/ci.yml' }], whole), { need: 2, allowOwner: false, ownerAgent: false });
  assert.equal(policyFor([{ filename: 'src/a.js' }], { core: { paths: ['src/**'] }, extra: { paths: null, review: { quorum: 3 } } }).need, 3);
  // Paths that are not a list of globs do not stop the gate: that project judges every file.
  for (const paths of ['src/**', {}, 7, ['src/**', 7], [null]]) {
    assert.deepEqual(policyFor([{ filename: 'docs/a.md' }], { core: { paths: ['docs/**'], review: tier }, bad: { paths, review: { quorum: 3 } } }),
      { need: 3, allowOwner: false, ownerAgent: false });
  }
});

test('the job that writes statuses loads only code that needs two approvals', async () => {
  const { requiredQuorum } = await import('../src/quorum.mjs');
  const root = new URL('..', import.meta.url).pathname;
  const core = JSON.parse(fs.readFileSync(path.join(root, '.swarm/projects/core/project.json'), 'utf8'));
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/swarm-review.yml'), 'utf8');
  // Everything the workflow executes: two checkouts of the default branch and the gate's own file.
  const steps = workflow.split('\n').map(line => /^\s*(?:- )?((?:run|uses|shell):.*)$/.exec(line)?.[1].trim()).filter(Boolean);
  assert.deepEqual(steps, ['uses: actions/checkout@v4', 'run: node src/review-status.mjs targets',
    'uses: actions/checkout@v4', 'run: node src/review-status.mjs "$NUMBER"']);
  const loaded = new Set();
  const load = (file) => {
    if (loaded.has(file)) return;
    loaded.add(file);
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    // Only plain import statements at the start of a line are followed, so nothing else may load code:
    // every `import` in the file must be one of them, and there is no require.
    const imports = [...source.matchAll(/^import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)];
    const reexports = [...source.matchAll(/^export\s+[^'"]*?\sfrom\s+['"]([^'"]+)['"]/gm)];
    assert.equal((source.match(/\bimport\b(?!\.meta\b)/g) || []).length, imports.length, file + ' loads code in a way this test cannot follow');
    assert.doesNotMatch(source, /\brequire\s*\(|createRequire|node:module|node:vm|node:worker_threads/, file + ' loads code in a way this test cannot follow');
    for (const [, spec] of [...imports, ...reexports]) {
      if (spec.startsWith('.')) load(path.posix.join(path.posix.dirname(file), spec));
      else assert.match(spec, /^node:/, file + ' imports ' + spec);
    }
  };
  load('src/review-status.mjs');
  assert.ok(loaded.size > 3 && loaded.has('src/review-policy.mjs') && loaded.has('src/quorum.mjs'));
  for (const file of loaded) assert.equal(requiredQuorum(core, [file]), 2, file + ' runs with status-write access');
});

test('the narrow entry runs the gate without the CLI', async () => {
  const { spawnSync } = await import('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-gate-'));
  fs.writeFileSync(path.join(dir, 'event.json'), JSON.stringify({ issue: { number: 8, pull_request: {} } }));
  const run = spawnSync(process.execPath, [new URL('../src/review-status.mjs', import.meta.url).pathname, 'targets'], {
    encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: path.join(dir, 'event.json'), GITHUB_OUTPUT: path.join(dir, 'out') },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'out'), 'utf8'), 'numbers=[8]\n');
  // Started through a symlink it still runs, and does not exit 0 having done nothing.
  fs.symlinkSync(new URL('..', import.meta.url).pathname, path.join(dir, 'link'));
  const linked = spawnSync(process.execPath, [path.join(dir, 'link', 'src', 'review-status.mjs'), 'targets'], {
    encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: path.join(dir, 'event.json'), GITHUB_OUTPUT: path.join(dir, 'out2') },
  });
  assert.equal(linked.status, 0, linked.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'out2'), 'utf8'), 'numbers=[8]\n');
});

test('any repository: the gate follows the default branch and reads its rules from the checkout it is given', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-gate-'));
  fs.mkdirSync(path.join(root, '.swarm/projects/demo'), { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm/projects/demo/project.json'),
    JSON.stringify({ review: { quorum: 1, ownerMayApprove: true, tiers: [{ paths: ['lib/**'], quorum: 2 }] } }));
  const on = (ref, more = {}) => ({ ...pr, ...more, base: { ...pr.base, ref, repo: { ...pr.base.repo, default_branch: 'trunk' } } });
  const writes = [];
  const api = (current, files) => async (route, body) => {
    if (body) { writes.push(body); return; }
    if (route === 'pulls/8') return current;
    if (route.startsWith('pulls/8/files?')) return files;
    if (route.startsWith('issues/8/comments?')) return [command()];
    if (route.startsWith('pulls/8/reviews?')) return [];
    throw new Error(route);
  };
  assert.equal((await publish(8, api(on('trunk'), [{ filename: 'README.md' }]), root)).description, 'Owner-approved (1/1)');
  assert.equal((await publish(8, api(on('trunk'), [{ filename: 'lib/a.js' }]), root)).state, 'pending');
  // A pull request into another branch is not this gate's business, even one called main.
  assert.equal(await publish(8, api(on('main'), [{ filename: 'README.md' }]), root), undefined);
  assert.equal(writes.length, 2);
  assert.deepEqual(await targets({}, async () => [on('trunk'), on('main', { number: 9 }), { ...pr, number: 10, base: {} }]), [8]);
  // No projects in the checkout: nothing can be approved.
  await assert.rejects(publish(8, api(on('trunk'), [{ filename: 'README.md' }]), fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-gate-'))), /ENOENT/);
  assert.equal(writes.at(-1).state, 'error');
});

test('the CLI runs the gate: swarm review-status targets writes the selected pull requests', async () => {
  const { spawnSync } = await import('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-gate-'));
  fs.writeFileSync(path.join(dir, 'event.json'), JSON.stringify({ issue: { number: 8, pull_request: {} } }));
  const run = spawnSync(process.execPath, [new URL('../bin/swarm.mjs', import.meta.url).pathname, 'review-status', 'targets'], {
    encoding: 'utf8', env: { ...process.env, SWARM_HOME: dir, GITHUB_EVENT_PATH: path.join(dir, 'event.json'), GITHUB_OUTPUT: path.join(dir, 'out') },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'out'), 'utf8'), 'numbers=[8]\n');
});
