// The mark every `swarm run` leaves: { ts, repo, status }, replaced whole on every run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readLastRun, writeLastRun, lastRunFile } from '../src/last-run.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-last-run-unit-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const home = (name) => path.join(tmp, name);

test('a written mark reads back as exactly ts, repo and status', () => {
  const root = home('write');
  const before = Date.now();
  assert.equal(writeLastRun({ repo: 'acme--tools', status: 'empty' }, root), true);
  const mark = readLastRun(root);
  assert.deepEqual(Object.keys(mark), ['ts', 'repo', 'status']);
  assert.equal(mark.repo, 'acme--tools');
  assert.equal(mark.status, 'empty');
  assert.equal(new Date(mark.ts).toISOString(), mark.ts);
  assert.ok(Date.parse(mark.ts) >= before - 1000);
  // Replaced whole, and no temporary file is left beside it.
  writeLastRun({ status: 'error' }, root);
  assert.deepEqual({ ...readLastRun(root), ts: 0 }, { ts: 0, repo: null, status: 'error' });
  assert.deepEqual(fs.readdirSync(root), ['last-run.json']);
});

test('a mark that cannot be written is skipped without throwing', () => {
  const root = home('unwritable');
  fs.mkdirSync(lastRunFile(root), { recursive: true });
  assert.equal(writeLastRun({ repo: 'x', status: 'quota' }, root), false);
  assert.ok(fs.statSync(lastRunFile(root)).isDirectory());
  assert.deepEqual(fs.readdirSync(root), ['last-run.json']);
  assert.equal(readLastRun(root), null);
});

test('reading gives null for no file and for anything that is not a mark', () => {
  assert.equal(readLastRun(home('none')), null);
  const texts = ['not json', 'null', '[]', '3', '{"status":"quota"}', '{"ts":"soon","status":"quota"}', '{"ts":"2026-12-16T08:00:00.000Z","status":3}', '{"ts":5,"status":"quota"}'];
  texts.forEach((text, i) => {
    const root = home(`bad-${i}`);
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(lastRunFile(root), text);
    assert.equal(readLastRun(root), null, text);
  });
  const root = home('good');
  fs.mkdirSync(root, { recursive: true });
  const m = { ts: '2026-12-16T08:00:00.000Z', repo: 'acme--tools', status: 'quota' };
  fs.writeFileSync(lastRunFile(root), JSON.stringify(m));
  assert.deepEqual(readLastRun(root), m);
});
