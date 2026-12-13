import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const site = new URL('../site/', import.meta.url);
const page = readFileSync(new URL('index.html', site), 'utf8');

test('the page requests the matching version of every local module', async () => {
  const map = page.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(map && map.index < page.indexOf('<script type="module">'), 'load the import map before the module script');
  const { imports } = JSON.parse(map[1]);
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
  assert.deepEqual(imports, expected, 'Update the import map in site/index.html to ' + JSON.stringify(expected, null, 2));
});
