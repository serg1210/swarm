import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dailyDigest } from '../src/digest.mjs';
import { pace } from '../src/pace.mjs';
import { main } from '../src/cli.mjs';
import { setLogSink } from '../src/util.mjs';

// Progress lines go to stderr: on stdout they can corrupt the results `node --test` reads there.
setLogSink((line) => process.stderr.write(line + '\n'));

const now = new Date('2026-12-12T23:00:00Z');
const r = (project, task, handle, ts) => ({ project, task, ts, signer: { handle } });
const projects = [{ id: 'core', name: 'Core', tasks: [{ id: 'a', title: 'A' }] }];

test('the headline count matches pace on the same history', () => {
  const receipts = [
    r('core', 'a', 'x', '2026-12-11T23:00:00Z'), // exactly 24 hours ago: outside both
    r('core', 'b', 'x', '2026-12-11T23:00:01Z'),
    r('core', 'c', 'x', '2026-12-12T23:00:00Z'), // exactly now: inside both
    r('core', 'd', 'x', '2026-12-12T23:00:01Z'),
    r('core', 'b', 'y', '2026-12-12T12:00:00Z'),
    { project: 'core', task: 'e', signer: { handle: 'x' }, ts: 'not a date' },
  ];
  const history = receipts.map((x) => ({ ref: `${x.project}/${x.task}`, mergedAt: x.ts }));
  const { day } = pace({ history, now });
  assert.equal(day, 2);
  assert.match(dailyDigest({ receipts, projects, now }), new RegExp(`^# Swarm, 2026-12-12: ${day} tasks merged\n`));
});

test('an empty or oversized handle is replaced or cut, and projects without merges are left out', () => {
  const long = 'a'.repeat(50);
  const text = dailyDigest({ receipts: [r('core', 'a', '@@@', '2026-12-12T22:00:00Z'), r('core', 'z', long, '2026-12-12T22:10:00Z'), r('other', 'q', undefined, '2026-12-12T22:20:00Z')], projects, now });
  assert.ok(text.includes('- A (anon)\n'));
  assert.ok(text.includes(`- z (${'a'.repeat(39)})\n`));
  assert.ok(text.startsWith('# Swarm, 2026-12-12: 3 tasks merged\n'));
  assert.equal(text.split('\n').filter((l) => l.startsWith('## ')).length, 1);
});

test('swarm digest --out writes the digest for a checkout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-digest-'));
  try {
    fs.mkdirSync(path.join(dir, '.swarm', 'projects'), { recursive: true });
    const out = path.join(dir, 'digest.md');
    await main(['digest', '--cwd', dir, '--out', out]);
    assert.match(fs.readFileSync(out, 'utf8'), /^# Swarm, \d{4}-\d{2}-\d{2}: no merges in the last 24 hours\n$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('names and titles are one line of inert Markdown, and an unknown task id is escaped, not dropped', () => {
  const evil = [{ id: 'core', name: 'Core\n# [x](y)', tasks: [{ id: 'a', title: 'Ping @everyone *now*\n<b>' }],
    milestones: [{ id: 'm', title: '## v1 | `x`', tasks: ['a'] }] }];
  const text = dailyDigest({ receipts: [r('core', 'a', 'x', '2026-12-12T22:00:00Z'), r('core', 'b_[1]', 'x', '2026-12-12T22:10:00Z')], projects: evil, now });
  assert.equal(text, [
    '# Swarm, 2026-12-12: 2 tasks merged', '',
    '## Core \\# \\[x\\]\\(y\\)',
    '- Ping @\u200beveryone \\*now\\* \\<b\\> (x)',
    '- b\\_\\[1\\] (x)', '',
    '\\#\\# v1 \\| \\`x\\`: 1 task today', '',
  ].join('\n'));
});
