import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = new URL('..', import.meta.url).pathname;

test('the npm package ships every site/ module that src/ imports', () => {
  const needed = new Set();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) walk(file);
      else if (e.name.endsWith('.mjs')) for (const m of fs.readFileSync(file, 'utf8').matchAll(/from '(?:\.\.\/)+site\/([\w-]+\.mjs)'/g)) needed.add('site/' + m[1]);
    }
  };
  walk(path.join(root, 'src'));
  assert.ok(needed.has('site/forecast.mjs'));
  const { files } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const file of needed) assert.ok(files.includes(file), `package.json "files" must list ${file}, or the packaged CLI cannot load it`);
});
