import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stampModules } from '../scripts/site-modules.mjs';

const site = new URL('../site/', import.meta.url);
const page = readFileSync(new URL('index.html', site), 'utf8');

test('the deployed page requests the matching version of every local module', async (t) => {
  const map = page.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(map && map.index < page.indexOf('<script type="module">'), 'load the import map before the module script');
  assert.ok(JSON.parse(map[1]).imports, 'the committed import map must be valid JSON');
  const expected = {};
  async function visit(source) {
    for (const [, names, path] of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](\.\/[^'"]+\.mjs)['"]/g)) {
      const file = new URL(path, site);
      const mod = await import(file.href);
      for (const name of names.split(',')) assert.ok(Object.hasOwn(mod, name.trim()), path + ' must export ' + name.trim());
      if (Object.hasOwn(expected, path)) continue;
      const body = readFileSync(file, 'utf8');
      const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
      expected[path] = path + '?v=' + hash;
      await visit(body);
    }
  }
  await visit(page);
  assert.ok(Object.keys(expected).length, 'expected local module imports');

  // The committed versions may be old: the deploy writes the real ones. Run it on a copy.
  const copy = mkdtempSync(join(tmpdir(), 'site-modules-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  cpSync(site, copy, { recursive: true });
  const dir = pathToFileURL(copy + sep);
  stampModules(dir);
  const stamped = readFileSync(new URL('index.html', dir), 'utf8').match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.deepEqual(JSON.parse(stamped[1]).imports, expected);
});
