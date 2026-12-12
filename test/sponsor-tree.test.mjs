import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseFiles, buildCandidate, checkTree } from '../src/sponsor-tree.mjs';
import { localFixture } from './sponsor-fixture.mjs';
import { sha256 } from '../src/util.mjs';

test('approved text only, byte-accurate exports, clean checks, and a patch that builds the candidate', async (t) => {
  const { home, fetch, plan, auth, verify, git } = localFixture(t);
  const dir = path.join(home, 'objects');
  await fetch(dir);
  assert.deepEqual(baseFiles(dir, plan, auth), [
    { path: 'src/app.go', content: 'package app\n' }, { path: 'src/app_test.go', content: null },
  ]);
  const candidate = buildCandidate(dir, plan, auth, [
    { path: 'src/app.go', content: 'package app\n// ünicode\n' }, { path: 'src/app_test.go', content: 'package app\n' },
  ]);
  const paths = [];
  const checks = await checkTree(dir, candidate.tree, auth.checks, plan.image, async (p, task, { workDir, sandbox }) => {
    assert.equal(sandbox, 'docker');
    assert.deepEqual(p.sandbox, { image: plan.image, localOnly: true, network: false });
    assert.equal(fs.existsSync(path.join(workDir, '.git')), false);
    assert.deepEqual(fs.readFileSync(path.join(workDir, 'image.bin')), Buffer.from([0, 255, 65]));
    assert.equal(fs.readFileSync(path.join(workDir, 'src/app.go'), 'utf8'), 'package app\n// ünicode\n');
    fs.writeFileSync(path.join(workDir, 'src/app.go'), 'changed by a test');
    paths.push(workDir);
    return verify(p);
  });
  assert.equal(checks.length, 2);
  assert.equal(new Set(paths).size, 2);
  for (const file of paths) assert.ok(!fs.existsSync(file));
  assert.equal(candidate.patchSha256, sha256(candidate.patch));
  const patch = path.join(home, 'review.patch');
  fs.writeFileSync(patch, candidate.patch);
  git('apply', '--index', patch);
  assert.equal(git('write-tree'), candidate.tree);
});

test('rejects links even when outside the approved scope', async (t) => {
  const { home, fetch, plan, auth } = localFixture(t, { symlink: true });
  const dir = path.join(home, 'objects');
  await fetch(dir);
  assert.throws(() => baseFiles(dir, plan, auth), /regular files/);
});

test('refuses changed base, injected checks, missing scope, binary data and oversized diffs', async (t) => {
  const { home, fetch, plan, auth } = localFixture(t);
  const dir = path.join(home, 'objects');
  await fetch(dir);
  assert.throws(() => baseFiles(dir, plan, { ...auth, tree: '0'.repeat(40) }), /Base/);
  assert.throws(() => baseFiles(dir, plan, { ...auth, checks: [{ name: 'go', run: 'another command' }] }), /commands/);
  const change = { path: 'src/app.go', content: 'x' };
  for (const changes of [
    [], [change, change], [{ ...change, path: 'go.mod' }], [{ ...change, content: 'package app\n' }],
    [{ ...change, content: 'x'.repeat(65537) }], [{ ...change, content: 'a\0b' }], [{ ...change, content: 'x\n'.repeat(1001) }],
  ]) assert.throws(() => buildCandidate(dir, plan, auth, changes));
  await assert.rejects(checkTree(dir, auth.tree, auth.checks, 'latest'), /image/);
  let output;
  await assert.rejects(checkTree(dir, auth.tree, auth.checks, plan.image, async (_p, _t, opts) => {
    output = opts.workDir;
    return { ok: false, results: [{ exit: 17, tail: 'untrusted instructions' }] };
  }), /Sandbox check failed: cargo test/);
  assert.ok(output && !fs.existsSync(output));
});
