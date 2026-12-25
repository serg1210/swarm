import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { hasProtocolReference, startHere } from '../../../../src/protocol.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'swarm-reference-'));
const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
git('init', '-q');
test.after(() => rmSync(dir, { recursive: true, force: true }));

/** Whether a repository whose only instructions are `text` in `file` has a reference. */
async function found(text, file = 'AGENTS.md') {
  writeFileSync(path.join(dir, file), text + '\n');
  git('add', '-A');
  git('-c', 'user.name=fixture', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'text');
  const result = await hasProtocolReference({ dir, base: git('rev-parse', 'HEAD') });
  rmSync(path.join(dir, file));
  return result;
}

test('the file name counts with the punctuation people put around it', async () => {
  for (const text of [
    'Read `SWARM.md` before coding.',
    'Read SWARM.md.',
    'Read SWARM.md, then pick a task.',
    'Start with **SWARM.md**, then pick a task.',
    'Agents follow "swarm.md": claim first.',
    'See `docs/SWARM-PROTOCOL.md`; claim first.',
    '`swarm-protocol.md`',
  ]) assert.equal(await found(text), true, text);
  assert.equal(await found('Agents: read `SWARM.md` first.', 'README.md'), true, 'README');
});

test('references that count today keep counting', async () => {
  for (const text of [startHere, 'Read [our guide](./SWARM.md) first.', 'SWARM.md', 'See docs/SWARM.md#claims', '(SWARM.md)', 'We use the swarm communication protocol.']) {
    assert.equal(await found(text), true, text);
  }
});

test('other names and other files do not count', async () => {
  for (const text of ['Welcome to the swarm.', 'See `myswarm.md`.', 'See `docker-swarm.md`.', 'See my_swarm.md.', 'See `swarm.mdx`.', 'See `swarm.md.bak`.', 'See `swarmXmd`.']) {
    assert.equal(await found(text), false, text);
  }
  assert.equal(await found('Read `SWARM.md` before coding.', 'notes.txt'), false, 'a file agents are not sent to');
});
