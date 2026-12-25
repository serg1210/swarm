import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { previewSponsor } from '../../../../src/sponsor-preview.mjs';

const TODAY = 'Could not read GitHub data. Check gh authentication, access and rate limits.';

/** The message of a preview that runs with this stand-in for `gh` (null: not installed). */
async function messageWith(gh) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-gh-reason-'));
  const PATH = process.env.PATH;
  try {
    if (gh !== null) {
      fs.writeFileSync(path.join(bin, 'err'), gh.stderr ?? '');
      fs.writeFileSync(path.join(bin, 'out'), gh.stdout ?? '');
      const cat = (name) => `while IFS= read -r l || [ -n "$l" ]; do printf '%s\\n' "$l"; done < '${path.join(bin, name)}'`;
      fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n${cat('out')}\n${cat('err')} >&2\nexit ${gh.code}\n`, { mode: 0o755 });
    }
    process.env.PATH = bin;
    const error = await previewSponsor('acme/widgets', { dryRun: true }).then(() => null, (e) => e);
    assert.ok(error instanceof Error, 'the preview is refused');
    return error.message;
  } finally {
    process.env.PATH = PATH;
    fs.rmSync(bin, { recursive: true, force: true });
  }
}

test('a repository GitHub does not know is named as the cause', async () => {
  const message = await messageWith({
    code: 1, stdout: '{"errors":[{"type":"NOT_FOUND","path":["stdout-only"]}]}',
    stderr: "\ngh: Could not resolve to a Repository with the name 'acme/widgets'.\nsecond line\n",
  });
  assert.match(message, /^Could not read GitHub data/);
  assert.match(message, /Could not resolve to a Repository with the name 'acme\/widgets'\./);
  assert.doesNotMatch(message, /stdout-only|second line|query|graphql|\n/, 'only the first line of stderr is shown');
});

test('a refused API and a rate limit are told apart', async () => {
  assert.match(await messageWith({ code: 1, stderr: 'gh: GraphQL is not available here (HTTP 403)\n' }), /^Could not read GitHub data.*GraphQL is not available here/);
  assert.match(await messageWith({ code: 1, stderr: 'gh: API rate limit exceeded for user ID 1. (HTTP 403)\n' }), /^Could not read GitHub data.*rate limit exceeded/);
});

test('a missing sign-in says how to sign in', async () => {
  for (const gh of [
    { code: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login\n' },
    { code: 1, stderr: 'gh: Bad credentials (HTTP 401)\n' },
  ]) {
    const message = await messageWith(gh);
    assert.match(message, /^Could not read GitHub data/);
    assert.match(message, /gh auth login/);
  }
});

test('a missing gh says what to install', async () => {
  const message = await messageWith(null);
  assert.match(message, /^Could not read GitHub data/);
  assert.match(message, /https:\/\/cli\.github\.com/);
});

test('what gh said is one short line of visible text', async () => {
  const message = await messageWith({ code: 1, stderr: 'gh: bad\u001b[31m\u202e\u200b name ' + 'x'.repeat(5000) + '\n' });
  assert.match(message, /gh: bad/);
  assert.doesNotMatch(message, /\p{C}/u);
  assert.ok(message.length <= 300, `${message.length} characters`);
});

test('with nothing to report the sentence stays, and other refusals are unchanged', async () => {
  assert.equal(await messageWith({ code: 1 }), TODAY);
  assert.equal(await messageWith({ code: 0, stdout: 'not json' }), TODAY);
  const answer = { data: { repository: { databaseId: 1, nameWithOwner: 'acme/widgets', visibility: 'PRIVATE', isArchived: false, isDisabled: false } } };
  assert.match(await messageWith({ code: 0, stdout: JSON.stringify(answer) }), /^Expected an active public repository/);
});
