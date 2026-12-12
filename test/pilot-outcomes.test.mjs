import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { pilotOutcomes } from '../src/pilot-outcomes.mjs';

const start = '2026-01-01T00:00:00Z';
const cutoff = '2026-01-08T00:00:00Z';
const adoption = { repo: 'org/demo', issue: 4, mergedAt: start, setupMinutes: 1.5 };
const attempt = { unaided: true, startedAt: start, verifiedPrAt: start, mergedAt: start, independent: true };
const report = (attempts, adoptions, asOf = cutoff) => pilotOutcomes({ attempts, adoptions }, asOf);

test('ties, partial attempts and millisecond boundaries use only the supplied clock', () => {
  const rows = [
    { unaided: false },
    { unaided: true, startedAt: cutoff },
    attempt,
    { ...attempt, independent: false },
    { ...attempt, mergedAt: '2026-01-02T00:00:00.000Z' },
    { ...attempt, mergedAt: '2026-01-02T00:00:00.001Z' },
  ];
  assert.deepEqual(report(rows, []), {
    invited: 6, unaided: 5, started: 5, verifiedPrs: 4, independentMerges24h: 2,
    repeated: 0, pending: 0, expired: 0, setupMinutes: 0,
  });
});

test('a request can move from pending to repeated, but never before it happens', () => {
  const next = { issue: 5, requestedAt: cutoff };
  const earlier = '2026-01-07T23:59:59.999Z';
  const later = '2026-01-08T00:00:00.001Z';
  const rows = [
    { ...adoption, next }, { ...adoption, repo: 'org/other', next: { ...next, requestedAt: later } },
    { ...adoption, repo: 'org/first', next: { ...next, requestedAt: '2025-12-31T23:59:59Z' } },
    { ...adoption, repo: 'org/missing' },
  ];
  const copy = structuredClone(rows);
  assert.equal(report([], rows, earlier).pending, 4);
  assert.equal(report([], rows).expired, 3);
  assert.equal(report([], rows).repeated, 1);
  assert.equal(report([], rows, later).repeated, 1);
  assert.equal(report([], rows).setupMinutes, 6);
  assert.deepEqual(rows, copy);
});

test('reject partial dates, calendar overflow, out-of-order events and inconsistent merge evidence', () => {
  for (const value of ['2026-01-01', '2026-01-01T24:00:00Z', '2026-02-29T00:00:00Z',
    '2025-12-01T00:00:00+00:00', '2026-01-01T00:00:00', null, 0]) {
    assert.throws(() => report([], [], value));
    assert.throws(() => report([{ ...attempt, startedAt: value }], []));
    assert.throws(() => report([], [{ ...adoption, mergedAt: value }]));
  }
  for (const row of [null, [], { unaided: false, independent: false }, { ...attempt, independent: undefined },
    { ...attempt, independent: 1 }, { unaided: true, verifiedPrAt: start }, { ...attempt, verifiedPrAt: cutoff },
    { ...attempt, mergedAt: '2026-01-09T00:00:00Z' }, { unaided: true, startedAt: '2026-01-09T00:00:00Z' }]) {
    assert.throws(() => report([row], []));
  }
});

test('reject malformed adoption data, ambiguous repositories and invalid issues', () => {
  for (const log of [null, {}, { attempts: [] }, { attempts: {}, adoptions: [] }]) {
    assert.throws(() => pilotOutcomes(log, cutoff));
  }
  for (const patch of [{ repo: 'org/demo/extra' }, { repo: 'org/..' }, { setupMinutes: Infinity },
    { setupMinutes: '2' }, { next: null }, { next: { issue: 5 } }]) {
    assert.throws(() => report([], [{ ...adoption, ...patch }]));
  }
  for (const issue of [0, 0.5, -2, '42', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => report([], [{ ...adoption, issue }]));
    assert.throws(() => report([], [{ ...adoption, next: { issue, requestedAt: cutoff } }]));
  }
  assert.throws(() => report([], [adoption, { ...adoption, repo: 'Org/Demo' }]));
});

const script = fileURLToPath(new URL('../src/pilot-outcomes.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, args, { encoding: 'utf8' });

test('the documented example works with a pilot log and the CLI prints only totals', t => {
  const doc = fs.readFileSync(new URL('../docs/PILOT.md', import.meta.url), 'utf8');
  const [log, expected] = [...doc.matchAll(/```json\n([\s\S]*?)\n```/g)].map(match => JSON.parse(match[1]));
  const asOf = doc.match(/node src\/pilot-outcomes\.mjs "[^"]+" (\S+)/)[1];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilot-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'outside Git.json');
  fs.writeFileSync(file, JSON.stringify(log));
  const result = run(script, file, asOf);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), expected);
  assert.deepEqual(fs.readdirSync(tmp), ['outside Git.json']);
  assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(log));
  const [first] = log.attempts;
  assert.throws(() => report([first, first], [], asOf));
  assert.throws(() => report([first, { ...first, slot: 2 }], [], asOf));
});

test('imports are silent and invalid files, arguments or rows expose no private data', t => {
  const imported = run('--input-type=module', '-e', 'import ' + JSON.stringify(new URL('../src/pilot-outcomes.mjs', import.meta.url).href));
  assert.equal(imported.status, 0);
  assert.equal(imported.stdout + imported.stderr, '');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilot-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'PRIVATE.json');
  const reject = (...args) => {
    const result = run(script, ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.trim());
    assert.doesNotMatch(result.stderr, /PRIVATE/);
  };
  reject();
  reject(file, cutoff);
  fs.writeFileSync(file, 'PRIVATE malformed JSON');
  reject(file, cutoff);
  fs.writeFileSync(file, JSON.stringify({ attempts: [{ unaided: 'PRIVATE' }], adoptions: [] }));
  reject(file, cutoff);
  reject(file, cutoff, 'PRIVATE');
});
