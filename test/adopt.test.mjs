import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { previewAdoption } from '../src/adopt.mjs';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const repo = 'Acme/widgets.1';
const url = 'https://github.com/' + repo;
const oid = 'a'.repeat(40), tree = 'b'.repeat(40), sha = 'c'.repeat(40);
const issue = (number, extra = {}) => ({
  number, title: 'Small fix ' + number, url: url + '/issues/' + number, state: 'OPEN',
  author: { login: 'dev' }, labels: { nodes: [{ name: 'good first issue' }] },
  assignees: { nodes: [] }, linkedPullRequests: { nodes: [] }, ...extra,
});

// A PATH containing only the fixture keeps the test entirely offline.
function fixture(t, { nodes = [], more = false, optOut = false, native = false } = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'adopt-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const gh = path.join(cwd, 'gh');
  fs.writeFileSync(gh, [
    '#!/bin/sh',
    'echo "$4" >> calls',
    '[ "$1 $2 $3" = "api --hostname github.com" ] || exit 1',
    'case "$4 $5 $6" in',
    '  "graphql -f query=query Target("*) printf "%s" "$TARGET" ;;',
    '  "graphql -f query=query Candidates("*) printf "%s" "$ISSUES" ;;',
    '  "--method GET repos/' + repo + '/git/trees/' + tree + '?recursive=1") printf "%s" "$TREE" ;;',
    '  "--method GET repos/' + repo + '/git/blobs/' + sha + '") printf "%s" "$BLOB" ;;',
    '  *) exit 1 ;;',
    'esac', '',
  ].join('\n'), { mode: 0o755 });
  const target = {
    nameWithOwner: repo, databaseId: 24, visibility: 'PUBLIC', viewerPermission: 'READ',
    isArchived: false, isDisabled: false, defaultBranchRef: { name: 'main', target: { oid, tree: { oid: tree } } },
    repositoryTopics: { nodes: optOut ? [{ topic: { name: 'no-swarm' } }] : [], pageInfo: { hasNextPage: false } },
  };
  const policy = Buffer.from('Please mention any automation.');
  const files = [
    { path: 'go.mod', type: 'blob', mode: '100644' },
    { path: 'CONTRIBUTING.md', type: 'blob', mode: '100644', sha, size: policy.length },
  ];
  if (native) files.push({ path: '.swarm/projects/widgets/project.json', type: 'blob' });
  const issues = { nodes, pageInfo: { hasNextPage: more, endCursor: 'page2' } };
  const env = {
    HOME: cwd, PATH: cwd, SWARM_HOME: path.join(cwd, 'home'), SWARM_NO_AUTO_UPDATE: '1',
    TARGET: JSON.stringify({ data: { repository: target } }),
    ISSUES: JSON.stringify({ data: { repository: { ...target, issues } } }),
    TREE: JSON.stringify({ sha: tree, truncated: false, tree: files }),
    BLOB: JSON.stringify({ sha, encoding: 'base64', content: policy.toString('base64') }),
  };
  const run = (...args) => spawnSync(process.execPath, [bin, 'adopt', ...args], { env, cwd, encoding: 'utf8', timeout: 15000 });
  return { cwd, run };
}

test('read-only CLI prints a bounded partial scan and strips control characters from the terminal', t => {
  const nodes = [
    issue(1, { assignees: { nodes: [{ login: 'taken' }] } }),
    issue(2, { linkedPullRequests: { nodes: [{ number: 55 }] } }),
    issue(3, { title: '[sWaRm] core/trim: Log' }),
    issue(4, { title: 'Fix\u2028lists', author: { login: 'dev\x1b[2J' } }),
    issue(5, { author: null }),
    ...Array.from({ length: 20 }, (_, i) => issue(i + 6)),
  ];
  const { cwd, run } = fixture(t, { nodes, more: true });
  const text = run(url + '/');
  assert.equal(text.status, 0, text.stderr);
  for (const phrase of [repo, oid, 'READ', 'administrator', 'CONTRIBUTING.md', 'not run', 'go test ./...',
    'partial scan', '1 assigned', '1 linked', '1 Swarm log', url + '/issues/4', '@dev', 'unknown author',
    'owner approval', 'editable paths', 'offline test', 'reviewer']) assert.ok(text.stdout.includes(phrase), phrase);
  assert.doesNotMatch(text.stdout, /[\x1b\u2028]|core\/trim|Please mention/);

  const result = run(repo, '--json');
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.more, true);
  assert.equal(data.skippedLogs, 1);
  assert.equal(data.scanned, 25);
  assert.equal(data.candidates.length, 19);
  assert.deepEqual(data.candidates[1], { issue: 5, title: 'Small fix 5', url: url + '/issues/5', author: null, status: 'draft' });
  assert.equal(data.candidates.at(-1).issue, 22);
  assert.deepEqual(data.policy.evidence, [{ path: 'CONTRIBUTING.md', sha }]);
  assert.deepEqual(fs.readdirSync(cwd).sort(), ['calls', 'gh']);
});

test('empty, opted out and already onboarded repositories give different next steps', t => {
  const empty = fixture(t).run(repo);
  assert.equal(empty.status, 0, empty.stderr);
  assert.match(empty.stdout, /Label an unassigned issue.*good first issue.*help wanted/);
  const optOut = fixture(t, { optOut: true });
  const denied = optOut.run(repo, '--json');
  assert.notEqual(denied.status, 0);
  assert.equal(denied.stdout, '');
  assert.match(denied.stderr, /No consent.*no-swarm/);
  assert.equal(fs.readFileSync(path.join(optOut.cwd, 'calls'), 'utf8'), 'graphql\n');
  const native = fixture(t, { native: true }).run(repo);
  assert.notEqual(native.status, 0);
  assert.ok(native.stderr.includes('swarm tasks --repo ' + repo));
});

test('reject invalid arguments before any lookup', async t => {
  const { cwd, run } = fixture(t);
  for (const args of [[], [repo, 'other/repo'], [repo, '--json=false'], [repo, '--json', '--json'],
    [repo, '--force'], [repo, '--__proto__=value'], ['--repo', repo], [url + '//']]) {
    assert.notEqual(run(...args).status, 0, JSON.stringify(args));
  }
  assert.deepEqual(fs.readdirSync(cwd), ['gh']);
  for (const input of [null, [repo], repo + '/', url + '/..', url + '/%2e', url + ':443', 'team/.', 'team/..']) {
    await assert.rejects(previewAdoption(input, { discover: () => assert.fail('unexpected lookup') }), /owner\/name/);
  }
});
