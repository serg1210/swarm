import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GitHubBoard } from '../src/board/github.mjs';
import { hasProtocolReference, guideMarker, protocolUrl, startHere } from '../src/protocol.mjs';

function repository(t, text) {
  const dir = mkdtempSync(path.join(tmpdir(), 'swarm-protocol-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  writeFileSync(path.join(dir, 'README.md'), text);
  writeFileSync(path.join(dir, 'unrelated.txt'), startHere);
  symlinkSync('unrelated.txt', path.join(dir, 'AGENTS.md'));
  git('add', '.');
  git('-c', 'user.name=fixture', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'initial');
  return { dir, base: git('rev-parse', 'HEAD'), branch: 'main' };
}

test('protocol preflight uses the pinned instructions and ignores unrelated files, symlinks and local changes', async t => {
  const absent = repository(t, 'Welcome to the swarm.');
  writeFileSync(path.join(absent.dir, 'README.md'), startHere);
  assert.equal(await hasProtocolReference(absent), false);
  await assert.rejects(hasProtocolReference({ ...absent, base: 'f'.repeat(40) }), /task base/);
  const present = repository(t, 'Read [our guide](./SWARM.md) first.');
  writeFileSync(path.join(present.dir, 'README.md'), 'Local edit');
  assert.equal(await hasProtocolReference(present), true);
  assert.equal(await hasProtocolReference(repository(t, startHere)), true);
});

const task = { status: 'ready', id: 'fix', ref: 'widget/fix', file: 'fix.md', size: 'S', title: 'Trim titles' };
function fixture(mirror, push = true, search) {
  const board = new GitHubBoard({ repo: 'org/widget', mirror });
  const logs = [{ number: 1, title: '[swarm] widget/fix: Trim titles', author_association: 'OWNER', body: 'Old log' }];
  board.api = async (method, endpoint, payload) => {
    if (method === 'GET' && endpoint.startsWith('search/issues?')) return search(endpoint);
    if (method === 'GET' && endpoint === 'repos/org/widget') return { permissions: { push } };
    if (method === 'GET' && endpoint.startsWith('repos/org/widget/issues?')) {
      return logs.filter(row => !!row.closed === endpoint.includes('state=closed'));
    }
    assert.equal(endpoint, 'repos/org/widget/issues');
    assert.equal(method, 'POST');
    const row = { ...payload, number: logs.length + 1, author_association: 'OWNER', html_url: 'guide' };
    logs.push(row);
    return row;
  };
  return { logs, sync: (tasks = [task], done = new Map()) =>
    board.sync([{ id: 'widget', tasks }], done, { publishGuide: true }) };
}

test('maintainer sync publishes one guide, ignores forged guides and PRs and respects closure', async t => {
  const { logs, sync } = fixture(repository(t, '# Project'));
  logs.push({ number: 2, author_association: 'NONE', body: guideMarker },
    { number: 3, author_association: 'OWNER', pull_request: {}, body: startHere });
  assert.equal((await sync()).guide, 'guide');
  assert.ok(logs[3].body.includes(protocolUrl));
  assert.match(logs[3].title, /Start here/);
  await sync();
  logs[3].closed = true;
  await sync();
  assert.equal(logs.length, 4);
  assert.equal(logs[0].body, 'Old log');
});

test('sync leaves documented repositories alone and skips unauthorized, invalid, draft and finished work', async t => {
  const existing = fixture(repository(t, startHere));
  await existing.sync();
  assert.equal(existing.logs.length, 1);
  const bare = repository(t, 'Plain');
  const volunteer = fixture(bare, false);
  await volunteer.sync();
  assert.equal(volunteer.logs.length, 1);
  const { logs, sync } = fixture(bare);
  logs.length = 0;
  await sync([{ ...task, status: 'draft' }]);
  await sync([task], new Map([['widget', new Set(['fix'])]]));
  await assert.rejects(sync([{ ...task, ref: 'other/fix' }]));
  assert.equal(logs.length, 0);
  await sync();
  assert.equal(logs.length, 2);
  assert.ok(logs[1].body.includes(protocolUrl));
  await sync();
  assert.equal(logs.length, 2);
});

test('large closed histories use one scoped search and never block task logs', async t => {
  const mirror = repository(t, 'Plain');
  const oldGuide = { author_association: 'OWNER', body: guideMarker };
  for (const [answer, expected] of [
    [{ incomplete_results: false, total_count: 0, items: [] }, 'create'],
    [{ incomplete_results: false, total_count: 1, items: [oldGuide] }, 'closed'],
    [{ incomplete_results: true, total_count: 0, items: [] }, 'defer'],
    [{ incomplete_results: false, total_count: 101, items: [] }, 'defer'],
    [null, 'defer'],
  ]) {
    const queries = [];
    const { logs, sync } = fixture(mirror, true, endpoint => {
      queries.push(decodeURIComponent(endpoint));
      if (!answer) throw Error('unavailable');
      return answer;
    });
    logs.length = 0;
    for (let number = 1; number <= 100; number++) logs.push({ number, closed: true, pull_request: {} });
    const result = await sync();
    assert.equal(queries.length, 1);
    assert.match(queries[0], /repo:org\/widget is:issue is:closed in:body "swarm-protocol"/);
    assert.equal(Boolean(result.guide), expected === 'create');
    assert.equal(Boolean(result.guideDeferred), expected === 'defer');
    assert.equal(result.opened.length, 1);
    assert.ok(logs.at(-1).body.includes(protocolUrl));
  }
});
