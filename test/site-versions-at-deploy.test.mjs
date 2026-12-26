import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stampModules } from '../scripts/site-modules.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const MAP = /<script type="importmap">([\s\S]*?)<\/script>/;
const versioned = (name, text) => name + '?v=' + createHash('sha256').update(text).digest('hex').slice(0, 12);

function folder(t, files = {}) {
  // The real path: on macOS the temporary folder is a symlink, and a script run through one is not seen as the entry file.
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'site-versions-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return { dir, url: pathToFileURL(dir + path.sep), page: () => fs.readFileSync(path.join(dir, 'index.html'), 'utf8') };
}
const html = (map, script) => `<p>$& before</p>\n${map}\n<script type="module">\n${script}\n</script>\n<p>after</p>\n`;
const oldMap = '<script type="importmap">{"imports":{"./a.mjs":"./a.mjs?v=old","./gone.mjs":"./gone.mjs?v=old"}}</script>';

test('the map gets each imported module once, and the rest of the page stays the same', (t) => {
  const a = "import { b } from './b.mjs';\nexport const a = b;\n";
  const b = "import {\n  a,\n} from './a.mjs';\nexport const b = () => a;\n"; // back to a: a loop must end
  const site = folder(t, { 'index.html': html(oldMap, "import { a } from './a.mjs';"), 'a.mjs': a, 'b.mjs': b, 'unused.mjs': '' });
  const before = site.page();
  stampModules(site.url);
  const after = site.page();
  assert.deepEqual(JSON.parse(MAP.exec(after)[1]).imports, { './a.mjs': versioned('./a.mjs', a), './b.mjs': versioned('./b.mjs', b) });
  assert.equal(after.replace(MAP, ''), before.replace(MAP, ''));
  stampModules(site.url);
  assert.equal(site.page(), after, 'a second run changes nothing');
});

test('a page without a map, or with a missing module, is an error and is not written', (t) => {
  for (const [map, script, error] of [['', '', /No import map/], [oldMap, "import { gone } from './gone.mjs';", /gone\.mjs/]]) {
    const site = folder(t, { 'index.html': html(map, script) });
    const before = site.page();
    assert.throws(() => stampModules(site.url), error);
    assert.equal(site.page(), before);
  }
});

test('the Pages step writes the versions, and only in the Pages job on main', (t) => {
  const { dir } = folder(t, { 'offline.mjs': "globalThis.fetch = async () => { throw Error('offline'); };\n" });
  for (const part of ['src', 'site', 'scripts', 'package.json']) fs.cpSync(path.join(root, part), path.join(dir, part), { recursive: true });
  const at = (file) => path.join(dir, file);
  fs.writeFileSync(at('site/data.json'), JSON.stringify({ projects: [], recent: [] }));
  fs.appendFileSync(at('site/live.mjs'), '\n// a change\n');
  const deploy = (GITHUB_REF) => spawnSync(process.execPath, ['--import', pathToFileURL(at('offline.mjs')).href, at('scripts/pages-activity.mjs')],
    { cwd: dir, encoding: 'utf8', env: { ...process.env, GH_TOKEN: 'fixture', GITHUB_REPOSITORY: 'serg1210/swarm', GITHUB_REF } });
  const before = fs.readFileSync(at('site/index.html'), 'utf8');
  assert.notEqual(deploy('refs/pull/1/merge').status, 0);
  assert.equal(fs.readFileSync(at('site/index.html'), 'utf8'), before);
  const run = deploy('refs/heads/main');
  assert.equal(run.status, 0, run.stderr);
  const { imports } = JSON.parse(MAP.exec(fs.readFileSync(at('site/index.html'), 'utf8'))[1]);
  assert.equal(imports['./live.mjs'], versioned('./live.mjs', fs.readFileSync(at('site/live.mjs'), 'utf8')));
});

test('no module is imported in a form the deploy does not version', () => {
  const site = path.join(root, 'site');
  for (const file of fs.readdirSync(site).filter(name => name === 'index.html' || name.endsWith('.mjs'))) {
    const source = fs.readFileSync(path.join(site, file), 'utf8');
    const named = [...source.matchAll(/import\s*\{[^}]+\}\s*from\s*['"]\.\/[^'"]+\.mjs['"]/g)].length;
    // Any static form: named, default, namespace, side effect or re-export. The two lazy vendor files are built, not static.
    const all = [...source.matchAll(/(?:\bfrom|\bimport)\s*['"]\.{1,2}\/[^'"]+['"]/g)].length;
    assert.equal(all, named, file + ' must import site modules as import { name } from \'./file.mjs\'');
  }
});
