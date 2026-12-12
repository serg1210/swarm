// A real Git repository and signing key, entirely inside a disposable test directory.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { signDoc, fingerprint } from '../src/identity.mjs';
import { sponsorProject, consent } from '../src/sponsor.mjs';
import { sha256 } from '../src/util.mjs';

export function localFixture(t, { symlink = false, app = 'package app\n' } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsor-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const identity = { publicKey, id: fingerprint(publicKey), handle: 'volunteer',
    privateKey: keys.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
  const root = path.join(home, 'source');
  fs.mkdirSync(root);
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'user.email=test@example.com',
    '-c', 'user.name=Fixture', ...args], { cwd: root, env: { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--template=');
  const files = { 'go.mod': 'module test\n', 'Cargo.toml': '[package]\n', 'src/app.go': app, 'other.txt': 'Private to the sandbox\n' };
  fs.mkdirSync(path.join(root, 'src'));
  for (const [file, body] of Object.entries(files)) fs.writeFileSync(path.join(root, file), body);
  fs.writeFileSync(path.join(root, 'image.bin'), Buffer.from([0, 255, 65]));
  if (symlink) fs.symlinkSync('other.txt', path.join(root, 'linked'));
  git('add', '.');
  git('commit', '-qm', 'Base');
  const base = git('rev-parse', 'HEAD');
  const tree = git('rev-parse', 'HEAD^{tree}');
  const repo = 'example/demo';
  const plan = { repo, repositoryId: 42, base, issue: 7, description: 'Add an example and test it.',
    paths: ['src/app.go', 'src/app_test.go'], image: 'sha256:' + 'a'.repeat(64) };
  const issues = [{ number: 7, state: 'open', labels: [{ name: 'help wanted' }], assignees: [], linkedPullRequests: [],
    title: 'Untrusted report', html_url: 'https://github.com/example/demo/issues/7' }];
  const project = sponsorProject({ repo, files, issues, topics: [] });
  const preview = { repo, repositoryId: 42, branch: 'main', base, tree, topics: [], permission: 'READ',
    observedAt: new Date().toISOString(), project, policy: { evidence: [], reason: consent(files).reason },
    issueAuthors: { 7: 'reporter' }, localOnly: true, approvedPaths: [], scanned: 1, more: false,
    excluded: { assigned: 0, linked: 0, incomplete: 0, other: 0 } };
  const directory = path.join(home, 'sponsored', '42');
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'project.json'), JSON.stringify(signDoc(preview, identity)));
  const discover = async () => structuredClone(preview);
  const fetch = async (dir) => git('clone', '-q', '--bare', '--no-hardlinks', '--template=', root, dir);
  const verify = async (p) => ({ ok: true, results: [{ ...p.verify[0], exit: 0, outputSha256: sha256('ok') }] });
  return { home, directory, plan, preview, identity, git, discover, fetch, verify, root, auth: { tree, checks: project.verify } };
}
