import test from 'node:test';
import assert from 'node:assert/strict';
import { previewAdoption, repository } from '../../../../src/adopt.mjs';

test('a clone address names the repository without its .git ending', async () => {
  for (const [input, repo] of [
    ['https://github.com/acme/widgets.git', 'acme/widgets'],
    ['https://github.com/Acme/widgets.1.git', 'Acme/widgets.1'],
    ['acme/widgets.git', 'acme/widgets'],
  ]) {
    assert.equal(repository(input), repo, input);
    let asked;
    await assert.rejects(previewAdoption(input, { discover: async (name) => { asked = name; throw new Error('stop'); } }), /stop/);
    assert.equal(asked, repo, 'the preview looks up ' + repo);
  }
});

test('a name that is only the ending is refused', () => {
  for (const input of ['https://github.com/acme/.git', 'acme/.git']) assert.throws(() => repository(input), undefined, input);
});

test('other names and addresses are read as before', () => {
  for (const [input, repo] of [
    ['acme/widgets', 'acme/widgets'], ['Acme/Widgets.js', 'Acme/Widgets.js'], ['acme/my.github.io', 'acme/my.github.io'],
    ['acme/legit', 'acme/legit'], ['https://github.com/acme/widgets', 'acme/widgets'], ['https://github.com/acme/widgets/', 'acme/widgets'],
  ]) assert.equal(repository(input), repo);
  for (const input of [undefined, null, '', 'widgets', 'https://github.com/acme', 'https://example.com/acme/widgets.git',
    'https://github.com:444/acme/widgets.git', 'https://github.com/acme/../widgets.git', 'https://github.com/acme/widgets/issues/3',
    'https://github.com/acme/widgets?tab=readme', 'acme/..']) {
    assert.throws(() => repository(input), undefined, String(input));
  }
});
