import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adoptCommand } from '../site/adopt.mjs';
import { previewAdoption } from '../src/adopt.mjs';

// Exercise both parsers without GitHub. Discovery receives only the canonical slug.
const discover = async repo => ({ repo, project: { tasks: [], verify: [] } });
const url = 'https://github.com/';

test('the static page and the CLI accept the same slugs, preserving case and length limits', async () => {
  for (const repo of ['a/b', 'Org_1/my.Repo-2', 'some-team/.github', 'a'.repeat(39) + '/' + 'b'.repeat(100)]) {
    for (const input of [repo, url + repo, url + repo + '/']) {
      const preview = await previewAdoption(input, { discover });
      assert.equal(preview.repo, repo);
      assert.equal(adoptCommand('  ' + input + '\n'), 'npx github:serg1210/swarm adopt ' + preview.repo);
    }
  }
});

test('invalid slugs and URL tricks never produce shell arguments or reach discovery', async () => {
  const invalid = ['a'.repeat(40) + '/r', 'o/' + 'r'.repeat(101), 'o/.', 'o/..', '_org/r', 'a/\u202er',
    'o/repo"foo', 'o/$(cmd)', 'o/r&&cmd', 'a/b\nc', 'a%2fb', 'o/r?x', 'o/r#main', 'a/../b', 'a/b/c'];
  for (const input of [...invalid, ...invalid.map(s => url + s), 'o/r/', url + 'o/r//',
    'https://github.com:443/a/b', 'https://github.com@other.test/a/b', 'http://github.com/a/b',
    'https://user@github.com/a/b', 'https://github.com/a/../o/r', 'https://github.com/a/b --plan file']) {
    assert.equal(adoptCommand(input), null, input);
    await assert.rejects(previewAdoption(input, { discover }), /owner\/name/);
  }
  for (const value of [null, undefined, 123, ['a/b'], {}, '  ']) assert.equal(adoptCommand(value), null);
});

test('the maintainer disclosure is mounted by its shared link and starts without a command', () => {
  const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const disclosure = page.match(/<details id="adopt" open>[\s\S]*?<\/details>/);
  const template = page.indexOf('<template id="adopt-view">');
  assert.ok(disclosure && template > 0 && disclosure.index > template && disclosure.index < page.indexOf('</template>', template));
  assert.match(page, /hash === '#adopt' \? 'adopt-view'/);
  assert.match(disclosure[0], /<summary>Add my repository<\/summary>/);
  assert.match(disclosure[0], /<label for="adopt-repo">/);
  assert.match(disclosure[0], /id="adopt-repo"[^>]*aria-describedby="adopt-error"[^>]*autocomplete="off"/);
  assert.match(disclosure[0], /role="status" id="adopt-error"/);
  assert.match(disclosure[0], /<code id="c-adopt"><\/code>/);
  assert.match(disclosure[0], /<button type="button"[^>]*data-copy="c-adopt" disabled>/);
  assert.doesNotMatch(disclosure[0], /<form\b/);
});
