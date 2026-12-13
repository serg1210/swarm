// Local, lazy ESM assets. No third-party requests from a volunteer's browser.
import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('.', import.meta.url));
const outdir = fileURLToPath(new URL('../../site/vendor/', import.meta.url));
await mkdir(outdir, { recursive: true });
const pins = JSON.parse(await readFile(join(root, 'package.json'))).dependencies;
const notices = [];
for (const [name, version] of Object.entries(pins)) {
  const dir = join(root, 'node_modules', name);
  const pkg = JSON.parse(await readFile(join(dir, 'package.json')));
  assert.equal(pkg.version, version, name);
  if (name === 'esbuild') continue;
  const license = (await readdir(dir)).find(path => /^licen[cs]e(\.(md|txt))?$/i.test(path));
  assert(license, 'Missing license for ' + name);
  notices.push(name + ' ' + version + '\n' + await readFile(join(dir, license), 'utf8'));
}
for (const [name, contents] of Object.entries({
  driver: "export {driver} from 'driver.js'; import 'driver.js/dist/driver.css';",
  fuse: "export {default} from 'fuse.js';",
  floating: "export {computePosition, autoUpdate, flip, shift, hide, size} from '@floating-ui/dom';",
})) {
  await build({ stdin: { contents, resolveDir: root }, bundle: true, format: 'esm', platform: 'browser',
    outfile: join(outdir, name + '.mjs'), minify: true, legalComments: 'inline' });
}
await writeFile(join(outdir, 'LICENSES.txt'), notices.join('\n\n'));
for (const file of ['driver.css','driver.mjs','floating.mjs','fuse.mjs']) {
  const asset = await readFile(join(outdir, file));
  assert(asset.length > 100, file);
  console.log(file, asset.length, 'bytes');
}
