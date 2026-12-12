import test from 'node:test';
import assert from 'node:assert/strict';
import { GitHubBoard } from '../../../../src/board/github.mjs';

const task = (id, status = 'ready') => ({
  id, ref: 'core/' + id, status, size: 'S', title: 'Trim text & keep tabs',
  file: '.swarm/projects/core/tasks/' + id + '.md',
});

function fixture(repo = 'example/widgets') {
  const board = new GitHubBoard({ repo, mirror: { branch: 'main' } });
  const writes = [];
  const url = 'https://github.com/' + repo + '/issues/8';
  board.api = async (method, endpoint, body) => {
    if (method === 'GET' && endpoint.startsWith('repos/' + repo + '/issues?')) {
      return [{ title: '[swarm] core/existing: Old log', author_association: 'OWNER', number: 7 }];
    }
    writes.push({ method, endpoint, body });
    return { html_url: url };
  };
  const sync = tasks => board.sync([{ id: 'core', tasks }], new Map([['core', new Set(['done'])]]));
  return { sync, writes, url };
}

test('new logs preview the intended repository with the Swarm CLI and leave other logs alone', async () => {
  const { sync, writes, url } = fixture();
  const t = task('trim');
  const result = await sync([task('existing'), task('held', 'blocked'), task('draft', 'draft'), task('done'), t]);
  assert.deepEqual(result, { opened: [{ ref: t.ref, url }], closed: [] });
  assert.equal(writes.length, 1);
  const [{ method, endpoint, body }] = writes;
  assert.equal(method, 'POST');
  assert.equal(endpoint, 'repos/example/widgets/issues');
  assert.equal(body.title, '[swarm] core/trim: ' + t.title);
  assert.ok(body.body.includes('blob/main/' + t.file));
  assert.match(body.body, /^```[^\n]*\nnpx github:serg1210\/swarm first --repo example\/widgets --task core\/trim\n```$/m);
  assert.doesNotMatch(body.body, /\brun --task|--start\b|\bswarm schedule|npx github:example\//);
  for (const detail of [/preview/i, /quota/i, /claim/i, /start/i, /public/i, /pull request/i]) {
    assert.match(body.body, detail);
  }
});

test('no new log advertises a command with invalid arguments', async () => {
  for (const [repo, ref] of [['example/widgets;echo', 'core/trim'], ['o/r', 'core/x --start other'], ['o/r', 'x']]) {
    const { sync, writes } = fixture(repo);
    await assert.rejects(sync([{ ...task('trim'), ref }]));
    assert.deepEqual(writes, []);
  }
});
