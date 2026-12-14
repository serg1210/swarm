import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { findSecrets } from '../src/secrets.mjs';
import { sealWork } from '../src/worker.mjs';

// Built by concatenation so this file never matches its own patterns (or a host's push protection).
const fake = {
  'a private key': '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----',
  'a GitHub token': 'gh' + 'o_' + 'A1b2C3d4'.repeat(5),
  'an AWS access key': 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP',
  'an AWS secret key': 'aws_secret_' + 'access_key = ' + 'wJalrXUtnFEMI/K7MDENG+bPxRfiCY'.padEnd(40, 'x'),
  'a Slack token': 'xo' + 'xb-' + '1234567890-abcdef',
  'an Anthropic API key': 'sk-' + 'ant-api03-' + 'x'.repeat(40),
  'an OpenAI API key': 'sk-' + 'proj-' + 'y'.repeat(40),
  'a Google API key': 'AI' + 'za' + 'S'.repeat(35),
};
const patch = (file, lines) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => '+' + l).join('\n')}\n`;

test('each secret kind in an added line is found, by file and kind only', () => {
  for (const [kind, value] of Object.entries(fake)) {
    const hits = findSecrets(patch('src/a.js', [`const x = "${value}";`]));
    assert.deepEqual(hits, [{ file: 'src/a.js', kind }], kind);
  }
});

test('the volunteer identity key is found by exact value', () => {
  const privateKey = 'MC4CAQAwBQYDK2VwBCIEI' + 'Q'.repeat(30);
  assert.deepEqual(findSecrets(patch('notes.md', [`key: ${privateKey}`]), { privateKey }), [{ file: 'notes.md', kind: 'your Swarm identity private key' }]);
});

test('removed and context lines are not scanned', () => {
  const p = `diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-${fake['a GitHub token']}\n+const ok = 1;\n`;
  assert.deepEqual(findSecrets(p), []);
});

test('normal code is not flagged', () => {
  const lines = [
    'const task = "risk-assessment-for-the-quarterly-skeleton-plan";',
    'export const AKIA = process.env.AWS_ACCESS_KEY_ID; // aws_secret_access_key is read from the environment',
    'const sha = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";',
    'const b64 = "MC4CAQAwBQYDK2VwBCIEIQ" + publicKey;',
    '// gh auth token prints a token like gho_xxx; never commit one',
    'if (line.includes("BEGIN PUBLIC KEY")) return;',
  ];
  assert.deepEqual(findSecrets(patch('src/b.mjs', lines), { privateKey: 'not-in-the-diff-'.repeat(4) }), []);
});

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-scan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.org', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.org' };
  const git = (...args) => spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' }).stdout.trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'hello\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  const seal = (fields) => sealWork({ workDir: dir, project: { id: 'p' }, task: { id: 't', ref: 'p/t', title: 'T' }, base, identity: { id: 'w', handle: 't', privateKey: 'p'.repeat(40) }, ...fields });
  return { dir, git, base, seal };
}

test('sealWork refuses a staged secret and commits nothing', (t) => {
  const { dir, git, base, seal } = repo(t);
  fs.writeFileSync(path.join(dir, 'a.txt'), `hello\n${fake['an AWS access key']}\n`);
  git('add', '-A');
  return assert.rejects(seal({}), (err) => /a\.txt: an AWS access key/.test(err.message) && !err.message.includes(fake['an AWS access key']) && git('rev-parse', 'HEAD') === base);
});

test('sealWork refuses a secret in the pull request text or the receipt report', async (t) => {
  const { dir, git, base, seal } = repo(t);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'hello\nworld\n');
  git('add', '-A');
  await assert.rejects(seal({ summary: `Done. Token: ${fake['a GitHub token']}` }), (err) => /the pull request text: a GitHub token/.test(err.message) && !err.message.includes(fake['a GitHub token']));
  await assert.rejects(seal({ report: { approach: fake['a Slack token'] } }), /the receipt: a Slack token/);
  assert.equal(git('rev-parse', 'HEAD'), base);
});
