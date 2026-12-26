// GitHub Pages caches index.html and each module on its own. The deploy gives every module the page
// imports a version from its content, so a visitor never runs a new page with an old module.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const MAP = /(?<=<script type="importmap">)[\s\S]*?(?=<\/script>)/;

/** Replace the import map of index.html in the folder URL `site`. Throws before writing if it cannot. */
export function stampModules(site) {
  const file = new URL('index.html', site);
  const page = fs.readFileSync(file, 'utf8');
  if (!MAP.test(page)) throw Error('No import map in site/index.html');
  const imports = {};
  const visit = (source) => {
    for (const [, name] of source.matchAll(/import\s*\{[^}]+\}\s*from\s*['"](\.\/[^'"]+\.mjs)['"]/g)) {
      if (Object.hasOwn(imports, name)) continue;
      const body = fs.readFileSync(new URL(name, site), 'utf8');
      imports[name] = name + '?v=' + createHash('sha256').update(body).digest('hex').slice(0, 12);
      visit(body);
    }
  };
  visit(page);
  fs.writeFileSync(file, page.replace(MAP, () => '\n' + JSON.stringify({ imports }, null, 2) + '\n'));
}
