import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintRepo } from '../../../../src/lint.mjs';
import { parseFrontmatter } from '../../../../src/util.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const doc = fs.readFileSync(path.join(root, 'docs', 'ADOPTING.md'), 'utf8');
// Headings inside a fenced example are not sections of the page.
const outline = doc.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/^## /gm, '#'));
const section = (title) => outline.split(/^## /m).find((part) => part.split('\n')[0].trim() === title) ?? '';
const project = section('Add a project');
const tasks = section('Write tasks');

/** The list entries that explain `key`: those that name it before their first sentence or colon ends. */
const entries = (text) => text.split(/^(?=- )/m).filter((part) => part.startsWith('- ')).map((part) => part.split(/\n(?!\n?  )/)[0].replace(/\s+/g, ' '));
const entry = (text, key) => entries(text).filter((e) => e.split(/[:.]\s/)[0].includes('`' + key + '`')).join(' ');

/** What `swarm lint` says about one project with these files. */
function lint(manifest, meta = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-docs-fields-'));
  try {
    const at = path.join(dir, '.swarm', 'projects', 'demo');
    fs.mkdirSync(path.join(at, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(at, 'project.json'), JSON.stringify(manifest));
    const lines = Object.entries({ title: 'One', ...meta }).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    fs.writeFileSync(path.join(at, 'tasks', 'one.md'), `---\n${lines.join('\n')}\n---\nDo it.\n`);
    return lintRepo(dir).map((p) => p.problem);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const good = { verify: [{ name: 'tests', run: 'npm test' }] };
const milestone = (extra) => ({ ...good, milestones: [{ id: 'm', benefit: 'Useful', tasks: ['one'], ...extra }] });
const words = (text) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1].replaceAll('"', ''));

test('the guide says what lint requires of a manifest', () => {
  assert.deepEqual(lint(good), []);
  assert.match(lint({}).join(), /verify/);
  assert.doesNotMatch(project.replace(/\s+/g, ' '), /every key is optional/i);
  assert.match(entry(project, 'verify'), /at least one|required/i);
  assert.notDeepEqual(lint(milestone({ benefit: 'x'.repeat(121) })), []);
  assert.deepEqual(lint(milestone({ benefit: 'x'.repeat(120) })), []);
  assert.match(entry(project, 'milestones'), /\b120\b/);
  assert.match(entry(project, 'rules'), /\b200\b/);
});

/** Frontmatter of every task file in this repository. */
const metas = fs.readdirSync(path.join(root, '.swarm', 'projects')).flatMap((id) => {
  const dir = path.join(root, '.swarm', 'projects', id, 'tasks');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => parseFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8')).meta) : [];
});

test('the size and status entries name the values lint accepts, and only those', () => {
  for (const [key, fallback] of [['size', 'M'], ['status', 'ready']]) {
    const text = entry(tasks, key);
    assert.notDeepEqual(lint(good, { [key]: 'swarm-probe' }), []);
    const accepted = [...new Set([fallback, ...metas.map((m) => m[key] ?? fallback)])].filter((value) => !lint(good, { [key]: value }).length);
    for (const value of accepted) assert.ok(words(text).includes(value), `the ${key} entry does not name ${value}`);
    assert.doesNotMatch(text, /any other value|such as/i, `the ${key} entry invites values lint rejects`);
  }
});

test('every key this repository uses in a manifest is explained', () => {
  const base = path.join(root, '.swarm', 'projects');
  const used = new Set();
  const nested = new Set();
  for (const id of fs.readdirSync(base)) {
    const file = path.join(base, id, 'project.json');
    if (!fs.existsSync(file)) continue;
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    Object.keys(manifest).forEach((k) => used.add(k));
    (manifest.milestones ?? []).forEach((m) => Object.keys(m).forEach((k) => nested.add(k)));
  }
  assert.deepEqual([...used].filter((k) => !entry(project, k)), []);
  const text = entry(project, 'milestones');
  assert.deepEqual([...nested].filter((k) => !words(text).join(' ').match(new RegExp(`\\b${k}\\b`))), []);
});

test('the milestones entry explains how to move a promise', () => {
  assert.match(lint(milestone({ opened: '2026-12-01', promise: {} })).join(), /promise/);
  assert.deepEqual(lint(milestone({ opened: '2026-12-01', promise: { promiseAt: '2026-12-20', at: '2026-12-10', reason: 'Scope grew' } })), []);
  const named = words(entry(project, 'milestones')).join(' ');
  for (const key of ['promise', 'promiseAt', 'at', 'reason']) assert.match(named, new RegExp(`\\b${key}\\b`), `milestones entry does not name ${key}`);
});

test('every frontmatter key this repository uses has an entry', () => {
  const used = new Set(metas.flatMap((m) => Object.keys(m)));
  const missing = [...used].filter((k) => !entry(tasks, k) && !tasks.includes(`\n${k}: `));
  assert.deepEqual(missing, []);
});

test('the example manifest and task pass lint, and the page keeps its sections', () => {
  const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(project)[1]);
  assert.deepEqual(lint(example), []);
  let at = -1;
  for (const title of ['Before you start', 'Add a project', 'Write tasks', 'Pin acceptance tests', 'Set up CI', 'Review and merge', 'Practice checks']) {
    const i = doc.indexOf(`\n## ${title}\n`);
    assert.ok(i > at, `missing or out of order: ${title}`);
    at = i;
  }
});
