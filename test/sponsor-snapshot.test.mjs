import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { fingerprint, signDoc } from '../src/identity.mjs';
import { previewSponsor } from '../src/sponsor-preview.mjs';
import { authorizeSponsor, validatePlan } from '../src/sponsor-snapshot.mjs';
import { canonicalJson, sha256 } from '../src/util.mjs';

const repo = 'example/demo';
const base = 'a'.repeat(40);
const tree = 'b'.repeat(40);
const plan = () => ({
  repo, base, repositoryId: 42, issue: 7, description: 'Handle empty input.',
  paths: ['src/main.go', 'src/main_test.go'], image: 'sha256:' + 'c'.repeat(64),
});

function volunteer() {
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  return { publicKey, privateKey, id: fingerprint(publicKey), handle: 'tester' };
}

// Produce a real signed preview without invoking gh or reading a volunteer's credentials.
async function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsor-snapshot-'));
  t.after(() => fs.rmSync(home, { force: true, recursive: true }));
  const identity = volunteer();
  const api = async (args) => {
    if (args[0] === 'graphql') return { data: { repository: {
      databaseId: 42, nameWithOwner: repo, visibility: 'PUBLIC', isArchived: false, isDisabled: false, viewerPermission: 'READ',
      defaultBranchRef: { name: 'main', target: { oid: base, tree: { oid: tree } } },
      repositoryTopics: { nodes: [], pageInfo: { hasNextPage: false } },
      issues: { pageInfo: { hasNextPage: false }, nodes: [{
        number: 7, title: 'Empty input', url: 'https://github.com/example/demo/issues/7', state: 'OPEN', author: { login: 'reporter' },
        labels: { nodes: [{ name: 'help wanted' }] }, assignees: { nodes: [] }, linkedPullRequests: { nodes: [] },
      }] },
    } } };
    assert.match(args[2], /\/git\/trees\//);
    return { sha: tree, truncated: false, tree: ['Cargo.toml', 'go.mod'].map((path) => ({ path, type: 'blob', mode: '100644' })) };
  };
  const { saved, ...preview } = await previewSponsor(repo, { dryRun: false, api, home, identity: () => identity });
  const discover = async (slug, opts) => {
    assert.equal(slug, repo);
    assert.deepEqual(opts, { dryRun: true });
    return previewSponsor(slug, { ...opts, api });
  };
  const write = (doc) => fs.writeFileSync(saved, JSON.stringify(doc));
  return { saved, preview, write, options: { home, identity, discover } };
}

test('the exact plan is returned unchanged, rejecting ambiguous inputs or an unpinned image', () => {
  const valid = Object.freeze(plan());
  assert.equal(validatePlan(valid), valid);
  for (const change of [
    { extra: 1 }, { repo: '../demo' }, { issue: '7' }, { issue: 0 }, { repositoryId: 1.5 }, { repositoryId: 2 ** 53 },
    { base: 'a'.repeat(39) }, { base: 'g'.repeat(40) }, { description: ' \t' }, { description: 'a'.repeat(2001) },
    { image: 'sha256:' + 'A'.repeat(64) }, { image: 'latest' }, { image: 'registry/image@' + valid.image }, { image: valid.image.toUpperCase() },
    { paths: [] }, { paths: Array.from({ length: 11 }, (_, i) => 'file' + i) }, { paths: new Array(1) },
    { paths: ['a', 'A'] }, { paths: ['a/main.go', 'a'] }, { paths: ['main.go', null] },
  ]) assert.throws(() => validatePlan({ ...valid, ...change }));
  for (const key of Object.keys(valid)) {
    const partial = plan();
    delete partial[key];
    assert.throws(() => validatePlan(partial));
  }
});

test('only literal source paths outside metadata, policy, licences and dependencies are approved', () => {
  for (const file of [
    '/tmp/file', 'a/../b', 'a//b', './a', 'a/', 'a\\b', '*', 'a/[bc]', 'a b', 'a:x', 'a\u0000', 'café', 'a/.env',
    '.git/config', '.github/workflows/test.yml', '.swarm/tasks/hi', 'src/.gitmodules', 'node_modules/x', 'docs/CONTRIBUTING.md',
    'AGENTS.md', 'docs/ai-policy.md', 'README.md', 'COPYING', 'LICENSE-MIT', 'licenses/a', 'Security.md', 'src/CODEOWNERS',
    'ui/package.json', 'package-lock.json', 'pnpm-lock.yaml', 'npm-shrinkwrap.json', 'yarn.lock', 'bun.lockb',
    'go.sum', 'src/Go.mod', 'go.work.sum', 'cargo.toml', 'Cargo.lock', 'setup.py', 'pyproject.toml', 'pytest.ini',
    'requirements-dev.txt', 'requirements/base.txt', 'uv.lock', 'Pipfile', 'Dockerfile',
  ]) assert.throws(() => validatePlan({ ...plan(), paths: [file] }), /path/, file);
});

test('a volunteer can pin a signed preview and refresh the selected issue independent of other issues', async (t) => {
  const { options, saved, preview } = await fixture(t);
  const result = await authorizeSponsor(plan(), options);
  const digest = sha256(canonicalJson(JSON.parse(fs.readFileSync(saved))));
  assert.deepEqual(result, { digest, tree, checks: preview.project.verify, author: 'reporter' });
  preview.observedAt = new Date(0).toISOString();
  preview.project.tasks.push({ ...preview.project.tasks[0], issue: 9, id: 'issue-9' });
  assert.deepEqual(await authorizeSponsor(plan(), { ...options, expectedDigest: digest, discover: async () => preview }), result);
});

test('local signature, volunteer, plan and command validation precede discovery', async (t) => {
  const { options, preview, saved, write } = await fixture(t);
  let calls = 0;
  options.discover = async () => { calls++; return preview; };
  await assert.rejects(authorizeSponsor(plan(), { ...options, identity: volunteer() }), /signature/);
  await assert.rejects(authorizeSponsor(plan(), { ...options, expectedDigest: 'stale' }), /digest/);
  for (const change of [{ repo: 'other/demo' }, { base: 'e'.repeat(40) }, { issue: 8 }, { repositoryId: 99 }]) {
    await assert.rejects(authorizeSponsor({ ...plan(), ...change }, options));
  }
  const signed = JSON.parse(fs.readFileSync(saved));
  write({ ...signed, sig: signed.sig + 'x' });
  await assert.rejects(authorizeSponsor(plan(), options), /signature/);
  write({ ...signed, tree: 'd'.repeat(40) });
  await assert.rejects(authorizeSponsor(plan(), options), /signature/);
  const checks = preview.project.verify;
  for (const verify of [[], [...checks].reverse(), [...checks, checks[0]], [{ name: 'go', run: 'echo skip' }]]) {
    preview.project.verify = verify;
    write(signDoc(preview, options.identity));
    await assert.rejects(authorizeSponsor(plan(), options), /checks/);
  }
  assert.equal(calls, 0);
});

test('changed target, permissions, policy, checks, eligibility or authorship halt local work', async (t) => {
  const { options, preview, write } = await fixture(t);
  for (const change of [
    { repo: 'other/demo' }, { repositoryId: 9 }, { base: 'c'.repeat(40) }, { tree: 'c'.repeat(40) },
    { branch: 'new' }, { permission: 'WRITE' }, { localOnly: false }, { approvedPaths: ['src/main.go'] },
    { topics: ['no-swarm'] }, { policy: { ...preview.policy, evidence: [{ path: 'README.md', sha: tree }] } },
    { project: { ...preview.project, verify: preview.project.verify.slice(1) } },
    { project: { ...preview.project, tasks: [] } },
    { project: { ...preview.project, tasks: [{ ...preview.project.tasks[0], status: 'assigned' }] } },
    { project: { ...preview.project, tasks: [{ ...preview.project.tasks[0], title: 'Updated' }] } },
    { issueAuthors: {} }, { issueAuthors: { 7: 'another' } },
  ]) {
    await assert.rejects(authorizeSponsor(plan(), { ...options, discover: async () => ({ ...preview, ...change }) }));
  }
  await assert.rejects(authorizeSponsor(plan(), { ...options, discover: async () => { throw new Error('No consent'); } }), /No consent/);
  preview.issueAuthors[7] = null;
  write(signDoc(preview, options.identity));
  const result = await authorizeSponsor(plan(), { ...options, discover: async () => preview });
  assert.equal(result.author, null);
});

test('reject links to a signed snapshot and replacements during discovery', async (t) => {
  const { options, preview, saved, write } = await fixture(t);
  const changing = plan();
  await assert.rejects(authorizeSponsor(changing, { ...options, discover: async () => {
    changing.paths.push('src/another.go');
    return preview;
  } }), /plan/);
  const discover = async () => {
    write(signDoc({ ...preview, scanned: 10 }, options.identity));
    return preview;
  };
  await assert.rejects(authorizeSponsor(plan(), { ...options, discover }), /snapshot changed/);
  fs.renameSync(saved, saved + '.bak');
  fs.symlinkSync(saved + '.bak', saved);
  await assert.rejects(authorizeSponsor(plan(), options), /symlink/);
  fs.unlinkSync(saved);
  fs.renameSync(saved + '.bak', saved);
  const dir = path.dirname(saved);
  fs.renameSync(dir, dir + '.bak');
  fs.symlinkSync(dir + '.bak', dir, 'dir');
  await assert.rejects(authorizeSponsor(plan(), options), /symlink/);
});
