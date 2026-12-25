import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAsset, loadContext, parseAsset, prose, sentences, words } from '../../../../gtm/checks/lib.mjs';

const gtm = fileURLToPath(new URL('../../../../gtm/', import.meta.url));
const file = path.join(gtm, 'assets', 'how-it-works.md');
const COMMAND = 'npx github:serg1210/swarm first';
const load = () => {
  assert.ok(fs.existsSync(file), 'gtm/assets/how-it-works.md does not exist');
  const asset = parseAsset(file);
  return { ...asset, text: prose(asset.body) };
};

test('the explainer channel is registered with a one-minute limit', () => {
  const ctx = loadContext(gtm);
  const channel = ctx.channels.explainer;
  assert.ok(channel, 'gtm/channels has no channel with id "explainer"');
  assert.ok(fs.existsSync(path.join(gtm, 'channels', 'explainer.json')));
  for (const key of ['name', 'purpose']) assert.ok(channel[key]?.trim(), `the channel needs "${key}"`);
  assert.ok(channel.minWords > 0 && channel.minWords < channel.maxWords, 'minWords must be below maxWords');
  assert.ok(channel.maxWords <= 170, `maxWords is ${channel.maxWords}`);
  assert.ok(Array.isArray(channel.requiredHeadings), 'requiredHeadings must be a list');
});

test('the explainer passes every harness check on its own channel', () => {
  const asset = load();
  assert.equal(asset.meta.channel, 'explainer');
  assert.ok(asset.meta.title);
  const res = checkAsset(file, loadContext(gtm));
  assert.ok(res.ok, JSON.stringify(res.results));
  const n = words(asset.text).length;
  assert.ok(n >= 80 && n <= 170, `${n} words`);
});

test('it follows one task from maintainer to merge, in order, and speaks to the reader', () => {
  const { text } = load();
  assert.match(text, /\byour?\b/i);
  assert.match(text, /\b(?:own|your) (?:machine|computer|laptop)\b/i);
  let rest = text;
  for (const step of ['maintainer', 'sandbox', 'receipt', 'review']) {
    const i = rest.search(new RegExp('\\b' + step, 'i'));
    assert.ok(i >= 0, `"${step}" is missing, or comes before an earlier step`);
    rest = rest.slice(i);
  }
});

test('it states a limit', () => {
  const honest = sentences(load().text.replace(/\s+/g, ' ')).filter((s) =>
    /\b(?:not|no|cannot|never|limits?|miss)\b|n['\u2019]t\b/i.test(s) && /\b(?:check|test|review|receipt|pass|quota|risk)/i.test(s));
  assert.ok(honest.length > 0, 'no sentence says what the checks, the review or the quota limits cannot do');
});

test('its one command is the free preview, once, at the very end', () => {
  const { body } = load();
  assert.equal(body.split(COMMAND).length - 1, 1, `expected "${COMMAND}" exactly once`);
  const blocks = [...body.matchAll(/```[^\n]*\n([\s\S]*?)```/g)];
  assert.equal(blocks.length, 1, 'expected one code block');
  assert.equal(blocks[0][1].trim(), COMMAND);
  assert.match(body.trimEnd(), /```$/, 'the command block must be the last thing on the page');
  assert.doesNotMatch(body.replace(COMMAND, ''), /\bnpx\s|\/plugin\s|`swarm\s/);
});

test('every number comes from facts.json', () => {
  const facts = fs.readFileSync(path.join(gtm, 'facts.json'), 'utf8');
  for (const n of load().text.match(/\$?\d+(?:[.,]\d+)*%?/g) || []) {
    assert.ok(facts.includes(n), `"${n}" is not in facts.json`);
  }
});

test('the explainer rubric has the sections reviewers use', () => {
  const rubric = path.join(gtm, 'rubrics', 'explainer.md');
  assert.ok(fs.existsSync(rubric), 'gtm/rubrics/explainer.md does not exist');
  const text = fs.readFileSync(rubric, 'utf8');
  const section = (name) => {
    const m = new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## )`, 'm').exec(text + '\n## ');
    assert.ok(m, `missing section: ${name}`);
    return m[1];
  };
  assert.ok(section('Reader').trim().length > 60);
  const criteria = section('Criteria').split('\n').filter((l) => l.startsWith('- [ ] '));
  assert.ok(criteria.length >= 5 && criteria.length <= 8, `${criteria.length} criteria`);
  assert.ok(criteria.some((c) => /limit/i.test(c)), 'needs a criterion about limits');
  const rejects = section('Automatic reject').split('\n').filter((l) => /^[-*] /.test(l));
  assert.ok(rejects.length >= 2 && rejects.length <= 4, `${rejects.length} automatic rejects`);
});
