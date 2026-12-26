import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adoptCommand } from '../../../../site/adopt.mjs';

test('the setup command has exactly one literal repository argument', () => {
  for (const input of ['Org/a.b_c-1', ' https://github.com/Org/a.b_c-1/ ']) {
    assert.equal(adoptCommand(input), 'npx github:serg1210/swarm adopt Org/a.b_c-1');
  }
  for (const bad of [null, '', 'org', 'o/..', '-user/repo', 'o/r --json', 'o/r;echo', 'o/r\nmore',
    'https://user@github.com/o/r', 'https://github.com:443/o/r', 'https://github.com/a/../o/r',
    'https://example.org/o/r', 'o/r#main', 'o/r?x', 'o/%72', 'https://github.com/o/r/issues/1']) {
    assert.equal(adoptCommand(bad), null);
  }
});

test('the page exposes maintainer discovery beside the contributor route', () => {
  const html = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /Add my repository/i);
  assert.match(html, /adoptCommand\s*\(/);
  assert.match(html, /docs\/ADOPTING\.md/);
  // The list of projects to contribute to links to the maintainer route.
  assert.match(html, /<section id="view-projects">[\s\S]*?<a href="\?view=add" data-nav>Add a project<\/a>[\s\S]*?<\/section>/);
});
