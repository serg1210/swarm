import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { must } from '../src/util.mjs';

test('gh signed out or missing: one plain line, not the raw command', async () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-gh-'));
  const PATH = process.env.PATH;
  try {
    // gh exits 4 when it needs a login.
    fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho "To get started with GitHub CLI, please run:  gh auth login" >&2\nexit 4\n', { mode: 0o755 });
    process.env.PATH = bin;
    await assert.rejects(must('gh', ['api', 'repos/a/b/issues']), (err) => {
      assert.equal(err.message, 'GitHub CLI is not signed in. Run `gh auth login`, then retry.');
      return true;
    });

    // An expired or revoked token: exit 1 with HTTP 401.
    fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho "HTTP 401: Bad credentials (https://api.github.com/repos/a/b/issues)" >&2\nexit 1\n', { mode: 0o755 });
    await assert.rejects(must('gh', ['api', 'repos/a/b/issues']), (err) => {
      assert.equal(err.message, 'GitHub CLI login has expired. Run `gh auth login`, then retry.');
      return true;
    });

    fs.rmSync(path.join(bin, 'gh'));
    await assert.rejects(must('gh', ['api', 'repos/a/b/issues']), /need the `gh` CLI \(https:\/\/cli\.github\.com\), signed in\.$/);
  } finally {
    process.env.PATH = PATH;
    fs.rmSync(bin, { recursive: true, force: true });
  }
});
