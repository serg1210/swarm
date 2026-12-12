import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fingerprint, verifyDoc } from '../src/identity.mjs';
import { previewSponsor } from '../src/sponsor-preview.mjs';
import { handle } from '../src/mcp.mjs';

const repo = 'acme/widgets';
const oid = 'a'.repeat(40);
const tree = 'b'.repeat(40);
const markdown = 'Please disclose automated changes.';
const issue = (number, extra = {}) => ({
  number, title: 'Improve widgets', url: 'https://github.com/' + repo + '/issues/' + number, state: 'OPEN',
  author: { login: 'reporter' }, labels: { nodes: [{ name: 'help wanted' }] }, assignees: { nodes: [] },
  linkedPullRequests: { nodes: [] }, ...extra,
});

function fixture({ files = { 'go.mod': '', 'README.md': markdown }, topics = [], pages = [[issue(1)]] } = {}) {
  const target = {
    nameWithOwner: repo, databaseId: 42, visibility: 'PUBLIC', isArchived: false, isDisabled: false,
    viewerPermission: 'READ', defaultBranchRef: { name: 'main', target: { oid, tree: { oid: tree } } },
    repositoryTopics: { nodes: topics.map((name) => ({ topic: { name } })), pageInfo: { hasNextPage: false } },
  };
  const listing = { sha: tree, truncated: false, tree: [] };
  const blobs = new Map();
  for (const [file, text] of Object.entries(files)) {
    const sha = (blobs.size + 1).toString(16).padStart(40, '0');
    listing.tree.push({ path: file, mode: '100644', type: 'blob', size: Buffer.byteLength(text), sha });
    blobs.set(sha, { sha, encoding: 'base64', content: Buffer.from(text).toString('base64') });
  }
  const calls = [];
  let index = 0;
  const api = async (args) => {
    if (args[0] === 'graphql') {
      assert.ok(args.includes('owner=acme') && args.includes('name=widgets'));
      assert.doesNotMatch(args[2], /mutation/);
      if (args[2].includes('query Target')) {
        calls.push('metadata');
        return { data: { repository: target } };
      }
      assert.match(args[2], /closedByPullRequestsReferences\(first:1,includeClosedPrs:false\)/);
      if (index) assert.ok(args.includes('after=page-' + index));
      calls.push('issues');
      const nodes = pages[index++];
      const pageInfo = { hasNextPage: index < pages.length, endCursor: 'page-' + index };
      return { data: { repository: { ...target, issues: { nodes, pageInfo } } } };
    }
    assert.deepEqual(args.slice(0, 2), ['--method', 'GET']);
    if (args[2] === 'repos/' + repo + '/git/trees/' + tree + '?recursive=1') {
      calls.push('tree');
      return listing;
    }
    assert.ok(args[2].startsWith('repos/' + repo + '/git/blobs/'));
    calls.push('blob');
    return blobs.get(args[2].split('/').at(-1));
  };
  return { calls, target, listing, blobs, api };
}

function isolated(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-sponsor-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  return { home, identity: () => ({ id: fingerprint(publicKey), handle: 'fixture', publicKey, privateKey }) };
}

test('dry run reads only pinned policy and package blobs, paginates and discards uncertain links', async (t) => {
  const { home } = isolated(t);
  const { api, calls } = fixture({
    files: { 'package.json': '{"scripts":{"test":"custom test command"}}', 'docs/CONTRIBUTING.md': markdown, 'lib/app.js': 'irrelevant' },
    pages: [[
      issue(1, { assignees: { nodes: [{ login: 'assigned' }] } }),
      issue(2, { linkedPullRequests: { nodes: [{ number: 101 }] } }),
      issue(3, { linkedPullRequests: null }), issue(4, { assignees: null }),
      issue(5, { url: 'https://github.com/acme/other/issues/5' }),
    ], [issue(6, { title: 'Fix\nwidget' })]],
  });
  const data = await previewSponsor(repo, { api, home, identity: () => assert.fail('unexpected signing') });
  assert.deepEqual(calls, ['metadata', 'tree', 'blob', 'blob', 'issues', 'issues']);
  assert.deepEqual(data.project.tasks.map((task) => task.issue), [6]);
  assert.deepEqual(data.issueAuthors, { 6: 'reporter' });
  assert.equal(data.project.tasks[0].title, 'Fix widget');
  assert.deepEqual(data.excluded, { assigned: 1, linked: 1, incomplete: 2, other: 1 });
  assert.equal(data.project.verify[0].run, 'npm test');
  assert.equal(data.base, oid);
  assert.equal(data.saved, null);
  assert.deepEqual(fs.readdirSync(home), []);
  assert.doesNotMatch(JSON.stringify(data), /custom test command|Please disclose/);
});

test('stop after 20 eligible tasks and flag unscanned pages', async () => {
  const { api, calls } = fixture({ pages: [Array.from({ length: 25 }, (_, i) => issue(i + 1)), [issue(26)]] });
  const data = await previewSponsor(repo, { api });
  assert.equal(data.project.tasks.length, 20);
  assert.equal(data.more, true);
  assert.equal(calls.filter((c) => c === 'issues').length, 1);
});

test('opt-outs, no checks and existing native tasks stop before issue collection', async () => {
  for (const [args, message] of [
    [{ topics: ['no-swarm'] }, /No consent/],
    [{ files: { '.swarm-optout': '', 'go.mod': '' } }, /No consent/],
    [{ files: { '.github/AI.md': 'We do not accept AI-generated contributions.', 'go.mod': '' } }, /No consent/],
    [{ files: { 'README.md': markdown } }, /No checks/],
    [{ files: { '.swarm/projects/core/project.json': '{}' } }, /already provides Swarm tasks/],
  ]) {
    const { api, calls } = fixture(args);
    await assert.rejects(previewSponsor(repo, { api }), message);
    assert.ok(!calls.includes('issues'));
  }
});

test('deny non-public, archived, transferred and partially readable repository data', async () => {
  for (const change of [
    (f) => { f.target.visibility = 'PRIVATE'; }, (f) => { f.target.isArchived = true; },
    (f) => { f.target.nameWithOwner = 'someone/else'; }, (f) => { f.target.databaseId = '../tmp'; },
    (f) => { f.target.repositoryTopics.pageInfo.hasNextPage = true; },
    (f) => { f.listing.truncated = true; }, (f) => { f.listing.sha = oid; },
    (f) => { f.listing.tree[1].mode = '120000'; }, (f) => { f.listing.tree[1].size = 900000; },
    (f) => { f.blobs.get(f.listing.tree[1].sha).content = ''; },
  ]) {
    const f = fixture();
    change(f);
    await assert.rejects(previewSponsor(repo, { api: f.api }));
    assert.ok(!f.calls.includes('issues'));
  }
});

test('write a signed local-only snapshot, refresh and refuse to replace tampered state', async (t) => {
  const { api, calls } = fixture();
  const options = { ...isolated(t), api, dryRun: false };
  const { saved } = await previewSponsor(repo, options);
  assert.equal(saved, path.join(options.home, 'sponsored', '42', 'project.json'));
  assert.deepEqual(calls, ['metadata', 'tree', 'blob', 'issues', 'metadata']);
  const data = JSON.parse(fs.readFileSync(saved, 'utf8'));
  assert.equal(verifyDoc(data).ok, true);
  assert.equal(data.localOnly, true);
  assert.deepEqual(data.approvedPaths, []);
  assert.equal(data.signer.id, options.identity().id);
  assert.equal(data.policy.evidence[0].path, 'README.md');
  assert.equal(data.project.limits.maxOpenPulls, 2);
  assert.equal(fs.statSync(saved).mode & 0o077, 0);
  assert.ok(!JSON.stringify(data).includes(options.identity().privateKey));
  await previewSponsor(repo, { ...options, api: fixture().api });
  await assert.rejects(previewSponsor(repo, { ...options, api: fixture().api, identity: isolated(t).identity }), /replace/);
  data.approvedPaths.push('*');
  fs.writeFileSync(saved, JSON.stringify(data));
  await assert.rejects(previewSponsor(repo, { ...options, api: fixture().api }), /replace/);
  assert.equal(fs.readFileSync(saved, 'utf8'), JSON.stringify(data));
});

test('a changed base or opt-out between preview and save prevents signing', async (t) => {
  for (const change of [
    (target) => { target.defaultBranchRef.target.oid = 'd'.repeat(40); },
    (target) => { target.repositoryTopics.nodes.push({ topic: { name: 'no-swarm' } }); },
  ]) {
    const { home } = isolated(t);
    const f = fixture();
    const api = async (args) => {
      const reply = await f.api(args);
      if (f.calls.at(-1) === 'issues') change(f.target);
      return reply;
    };
    await assert.rejects(previewSponsor(repo, { api, home, dryRun: false, identity: () => assert.fail('unexpected signing') }), /changed|No consent/);
    assert.deepEqual(fs.readdirSync(home), []);
  }
});

test('CLI and MCP reject unsafe repositories and ambiguous writes before network access', async () => {
  const cli = (args) => execFileSync(process.execPath, ['bin/swarm.mjs', 'sponsor', ...args], { stdio: 'pipe' });
  assert.throws(() => cli(['../bad', '--dry-run']), /owner\/name/);
  assert.throws(() => cli([repo, '--dry_run', 'true']), /Usage/);
  const tools = (await handle({ id: 1, method: 'tools/list' })).result.tools;
  const tool = tools.find((entry) => entry.name === 'swarm_sponsor');
  assert.equal(tool.inputSchema.properties.dry_run.default, true);
  for (const args of [{ repo: 'owner/..' }, { repo, dry_run: 'false' }, { repo, dryRun: false }]) {
    const { result } = await handle({ id: 2, method: 'tools/call', params: { name: tool.name, arguments: args } });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /owner\/name|dry_run/);
  }
});
