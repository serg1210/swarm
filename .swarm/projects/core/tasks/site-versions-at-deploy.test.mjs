import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'site-versions-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// The deploy reads GitHub. Here it gets no answer, which it must survive, and no network is used.
const offline = path.join(tmp, 'offline.mjs');
fs.writeFileSync(offline, "globalThis.fetch = async () => { throw Error('offline'); };\n");

const MAP = /<script type="importmap">([\s\S]*?)<\/script>/;
let next = 0;
/** A copy of the parts of the repository the page is built from, with data.json as an earlier step leaves it. */
function checkout() {
  const dir = path.join(tmp, `repo-${next++}`);
  for (const part of ['src', 'site', 'scripts', 'package.json', 'test/site-modules.test.mjs']) fs.cpSync(path.join(root, part), path.join(dir, part), { recursive: true });
  fs.writeFileSync(path.join(dir, 'site/data.json'), JSON.stringify({ projects: [], recent: [] }));
  const at = (file) => path.join(dir, file);
  const env = { ...process.env, GH_TOKEN: 'fixture', GITHUB_REPOSITORY: 'serg1210/swarm', GITHUB_REF: 'refs/heads/main' };
  delete env.NODE_TEST_CONTEXT; // the copy's own test run reports for itself
  return {
    read: (file) => fs.readFileSync(at(file), 'utf8'),
    write: (file, text) => fs.writeFileSync(at(file), text),
    deploy: (extra) => spawnSync(process.execPath, ['--import', offline, at('scripts/pages-activity.mjs')], { cwd: dir, encoding: 'utf8', env: { ...env, ...extra } }),
    siteTest: () => spawnSync(process.execPath, ['--test', at('test/site-modules.test.mjs')], { cwd: dir, encoding: 'utf8', env }),
  };
}
const version = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const imports = (page) => JSON.parse(MAP.exec(page)[1]).imports;
/** What the map should hold, worked out here so the test does not lean on the committed one. */
function expected(read) {
  const found = {};
  const visit = (source) => {
    for (const [, name] of source.matchAll(/import\s*\{[^}]+\}\s*from\s*['"](\.\/[^'"]+\.mjs)['"]/g)) {
      if (name in found) continue;
      const body = read('site/' + name.slice(2));
      found[name] = `${name}?v=${version(body)}`;
      visit(body);
    }
  };
  visit(read('site/index.html'));
  return found;
}

test('a changed module needs no edit to the page', () => {
  const repo = checkout();
  repo.write('site/live.mjs', repo.read('site/live.mjs') + '\n// a change\n');
  const run = repo.siteTest();
  assert.equal(run.status, 0, run.stdout.slice(0, 3000));
});

test('the site test still catches an import its module does not export, and a map after the script', () => {
  const missing = checkout();
  missing.write('site/live.mjs', missing.read('site/live.mjs').replace(/export function/g, 'function'));
  assert.notEqual(missing.siteTest().status, 0);
  const late = checkout();
  const page = late.read('site/index.html');
  const map = MAP.exec(page)[0];
  late.write('site/index.html', page.replace(map, () => '').replace('</body>', () => map + '</body>'));
  assert.notEqual(late.siteTest().status, 0);
});

test('the deploy writes the version of every module the page loads, and nothing else', () => {
  const repo = checkout();
  // One module changed, and one new module reached only through another, in no committed map.
  repo.write('site/added.mjs', 'export const added = 1;\n');
  repo.write('site/live.mjs', "import { added } from './added.mjs';\n" + repo.read('site/live.mjs') + '\nexport const also = added;\n');
  const before = repo.read('site/index.html');
  const run = repo.deploy();
  assert.equal(run.status, 0, run.stderr);
  const after = repo.read('site/index.html');
  const map = imports(after);
  assert.deepEqual(map, expected(repo.read));
  assert.ok(map['./added.mjs'] && map['./live.mjs']);
  assert.equal(after.replace(MAP, ''), before.replace(MAP, ''), 'only the map changes');
  assert.ok(JSON.parse(repo.read('site/data.json')).activity, 'the activity feed is still written');
  // A second deploy of the same files gives the same page.
  assert.equal(repo.deploy().status, 0);
  assert.equal(repo.read('site/index.html'), after);
});

test('a page that cannot be versioned is not deployed', () => {
  const noMap = checkout();
  noMap.write('site/index.html', noMap.read('site/index.html').replace(MAP, ''));
  assert.notEqual(noMap.deploy().status, 0);
  const noModule = checkout();
  noModule.write('site/index.html', noModule.read('site/index.html').replace('<script type="module">', "<script type=\"module\">\n  import { gone } from './gone.mjs';"));
  assert.notEqual(noModule.deploy().status, 0);
});

test('outside the Pages job on main the page is left alone', () => {
  const repo = checkout();
  const before = repo.read('site/index.html');
  assert.notEqual(repo.deploy({ GITHUB_REF: 'refs/pull/1/merge' }).status, 0);
  assert.equal(repo.read('site/index.html'), before);
});

test('contributors are no longer told to edit the versions', () => {
  const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.doesNotMatch(agents, /update its import-map hash/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'site/index.html'), 'utf8'), /The site test prints any needed updates/);
});
