import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAsset, loadContext, parseAsset, prose } from '../../../../gtm/checks/lib.mjs';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const gtm = path.join(repo, 'gtm');
const file = path.join(gtm, 'assets', 'first-run.md');
const SECTIONS = ['Before you start', 'Preview one task', 'Start it', 'What becomes public', 'If it stops'];
const load = () => {
  assert.ok(fs.existsSync(file), 'gtm/assets/first-run.md does not exist');
  return parseAsset(file);
};
/** Text of one `##` section, code included. */
const section = (name) => {
  const parts = load().body.split(/^##\s+/m).slice(1);
  const part = parts.find((p) => p.split('\n')[0].toLowerCase().includes(name.toLowerCase()));
  assert.ok(part, `missing section: ${name}`);
  return part.slice(part.indexOf('\n'));
};

test('the first-run channel is registered with its length and sections', () => {
  const channel = loadContext(gtm).channels['first-run'];
  assert.ok(channel, 'gtm/channels has no channel with id "first-run"');
  assert.ok(fs.existsSync(path.join(gtm, 'channels', 'first-run.json')));
  for (const key of ['name', 'purpose']) assert.ok(channel[key]?.trim(), `the channel needs "${key}"`);
  assert.deepEqual([channel.minWords, channel.maxWords], [250, 500]);
  assert.deepEqual(channel.requiredHeadings.map((h) => h.toLowerCase()), SECTIONS.map((h) => h.toLowerCase()));
});

test('the walkthrough passes every harness check on its own channel', () => {
  const asset = load();
  assert.equal(asset.meta.channel, 'first-run');
  const res = checkAsset(file, loadContext(gtm));
  assert.ok(res.ok, JSON.stringify(res.results));
});

test('the five sections come in the order a volunteer needs them', () => {
  const headings = [...load().body.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1].toLowerCase());
  const at = SECTIONS.map((s) => headings.findIndex((h) => h.includes(s.toLowerCase())));
  assert.ok(at.every((i) => i >= 0), `sections found: ${headings.join(' | ')}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('it names the tools, the free preview and the start command the preview prints', () => {
  const before = section('Before you start');
  for (const tool of [/node/i, /\bgit\b/i, /github cli|`gh`/i, /bubblewrap/i, /docker/i]) assert.match(before, tool);
  const block = /```[^\n]*\n([\s\S]*?)```/.exec(section('Preview one task'));
  assert.ok(block, 'the preview command needs a code block');
  assert.equal(block[1].trim(), 'npx github:serg1210/swarm first');
  assert.match(section('Start it'), /print/i, 'say that the preview printed the start command');
  assert.doesNotMatch(load().body, /--start\b/, 'the start command is bound to a commit; do not write one out');
});

test('it says what a run costs, and that the quota check has a limit', () => {
  const start = section('Start it');
  assert.match(start, /\bone attempt\b/i);
  assert.match(start, /\bquota\b/i);
  assert.match(start, /20%/);
  assert.match(start, /\b(?:not|no|cannot|never)\b|n['\u2019]t\b/i);
  assert.match(start, /public/i, 'point to what becomes public before the reader starts');
});

test('it says what becomes public, and under whose name', () => {
  const open = section('What becomes public');
  assert.match(open, /\bclaim/i);
  assert.match(open, /pull request/i);
  assert.match(open, /your (?:own )?(?:GitHub|name|account)/i);
});

test('it explains a stop and links the pilot report form', () => {
  const stop = section('If it stops');
  assert.match(stop, /\btaken\b|\bclaimed\b/i);
  assert.match(stop, /\bquota\b/i);
  assert.match(stop, /https:\/\/github\.com\/serg1210\/swarm\/issues\/new\?template=pilot-report\.yml/);
});

test('every swarm command it names is in the README, and none is a second request', () => {
  const { body } = load();
  const known = new Set([...fs.readFileSync(path.join(repo, 'README.md'), 'utf8').matchAll(/^\| `swarm ([a-z-]+)/gm)].map((m) => m[1]));
  assert.ok(known.has('first'));
  const code = [...body.matchAll(/```[^\n]*\n([\s\S]*?)```|`([^`\n]+)`/g)].map((m) => m[1] ?? m[2]).join('\n');
  const used = [...code.matchAll(/(?:^|[\s/])swarm\s+([a-z][a-z-]*)/g)].map((m) => m[1]);
  for (const name of used) assert.ok(known.has(name), `"swarm ${name}" is not in the README's Commands table`);
  for (const name of ['schedule', 'boost', 'connect', 'choose']) assert.ok(!used.includes(name), `"swarm ${name}" asks for more than one task`);
});

test('every number comes from facts.json', () => {
  const facts = fs.readFileSync(path.join(gtm, 'facts.json'), 'utf8');
  const text = prose(load().body).replace(/https?:\/\/\S+/g, ' ').replace(/^\s*\d+[.)]\s/gm, ' ');
  for (const n of text.match(/\$?\d+(?:[.,]\d+)*%?/g) || []) assert.ok(facts.includes(n), `"${n}" is not in facts.json`);
});

test('the first-run rubric has the sections reviewers use', () => {
  const rubric = path.join(gtm, 'rubrics', 'first-run.md');
  assert.ok(fs.existsSync(rubric), 'gtm/rubrics/first-run.md does not exist');
  const text = fs.readFileSync(rubric, 'utf8');
  const part = (name) => {
    const m = new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## )`, 'm').exec(text + '\n## ');
    assert.ok(m, `missing section: ${name}`);
    return m[1];
  };
  assert.ok(part('Reader').trim().length > 60);
  const criteria = part('Criteria').split('\n').filter((l) => l.startsWith('- [ ] '));
  assert.ok(criteria.length >= 5 && criteria.length <= 8, `${criteria.length} criteria`);
  assert.ok(criteria.some((c) => /limit/i.test(c)), 'needs a criterion about limits');
  const rejects = part('Automatic reject').split('\n').filter((l) => /^[-*] /.test(l));
  assert.ok(rejects.length >= 2 && rejects.length <= 4, `${rejects.length} automatic rejects`);
});
