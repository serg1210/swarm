import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { guidedNames } from '../../../../src/runners/index.mjs';
import { permissions } from '../../../../src/runners/opencode.mjs';
import { ALWAYS_PROTECTED, loadProjects } from '../../../../src/project.mjs';
import { ownerMayApprove } from '../../../../src/quorum.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const doc = fs.readFileSync(new URL('../../../../docs/SECURITY.md', import.meta.url), 'utf8');
const section = (title) => doc.split(/^## /m).find((part) => part.startsWith(title)) ?? '';
const protects = section('What Swarm protects against');
const limits = section('What it does not protect against');
/** Top-level and nested list entries of a section, each on one line. */
const entries = (text) => text.split(/^(?= *- )/m).filter((part) => /^ *- /.test(part)).map((part) => part.split(/\n\n/)[0].replace(/\s+/g, ' ').trim());
const entry = (pattern, text = protects) => entries(text).find((e) => pattern.test(e)) ?? '';

test('every agent offered to a volunteer has an entry', () => {
  assert.ok(guidedNames.length >= 3);
  const missing = guidedNames.filter((name) => !entry(new RegExp(`^- \\*{1,2}${name}( code)?( runner)?:?\\*{1,2}`, 'i')));
  assert.deepEqual(missing, []);
});

test('the OpenCode entry matches the permissions Swarm gives it', () => {
  const rules = permissions();
  assert.deepEqual([rules.bash, rules.webfetch, rules.external_directory], ['deny', 'deny', 'deny']);
  const text = entry(/^- \*{1,2}OpenCode/i);
  assert.match(text, /\bshell\b/i);
  assert.match(text, /\bweb\b/i);
  assert.match(text, /\bclone\b|work directory/i);
});

test('the review rule names the exception a project can switch on', () => {
  assert.ok(loadProjects(root).some(ownerMayApprove), 'no project here uses the exception any more; update the page and this task');
  const text = entry(/approve its own work|own work|own submission/i);
  assert.match(text, /`(review\.)?ownerMayApprove`/);
  assert.match(text, /reject/i);
  assert.doesNotMatch(text, /counted only from keys other than the submitter's\./);
});

test('the protected files entry covers every always-protected path', () => {
  const text = entry(/may never change/i).toLowerCase();
  // The last fixed part of each glob, without extension or plural: .swarm/projects/*/tasks/** is "task".
  const names = ALWAYS_PROTECTED.map((glob) => glob.split('/').filter((part) => !part.includes('*')).at(-1))
    .map((name) => (name.startsWith('.') ? name : name.replace(/\.\w+$/, '')).replace(/s$/, ''));
  assert.deepEqual(names.filter((name) => !text.includes(name)), []);
});

test('the page says submissions are scanned for credentials', () => {
  const text = entries(protects).find((e) => /\bscan/i.test(e)) ?? '';
  assert.match(text, /credential|secret|key/i);
  assert.match(text, /push|submi|publish/i);
});

test('the existing protections and limits stay', () => {
  for (const pattern of [/--restricted/, /permission profile/i, /swarm mcp/, /seatbelt/i, /bubblewrap/i, /docker/i, /ed25519/, /base commit/, /symlinks and submodules/i, /--unsafe-no-sandbox/]) assert.match(protects, pattern);
  for (const pattern of [/prompt injection/i, /shell/i, /several keys/i, /maintainer/i, /sandbox\.network/, /self-reported/i, /"autoUpdate": false/]) assert.match(limits, pattern);
});
