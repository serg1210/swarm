import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { waitForArtifact } from '../scripts/pages-artifact.mjs';

const env = { GITHUB_REPOSITORY: 'serg1210/swarm', GITHUB_REF: 'refs/heads/main',
  GITHUB_RUN_ID: '49890005069', GITHUB_RUN_ATTEMPT: '2', PAGES_ARTIFACT_ID: '42', GH_TOKEN: 'fixture' };
const item = { id: 42, name: 'github-pages-2', workflow_run: { id: 49890005069 },
  expired: false, expires_at: '2099-01-01T00:00:00Z', size_in_bytes: 200648 };
const page = (...artifacts) => ({ total_count: artifacts.length, artifacts });

function fixture(...pages) {
  const calls = [], delays = [];
  const request = async (url, opts) => {
    calls.push({ url, opts });
    return Response.json(pages.length > 1 ? pages.shift() : pages[0]);
  };
  return { calls, delays, run: (settings = env) => waitForArtifact(settings, request, async ms => delays.push(ms)) };
}

test('Pages waits for stable visibility of the exact upload on the current run and attempt', async () => {
  const f = fixture(page(), page(item), page(), page(item));
  await f.run();
  assert.equal(f.calls.length, 5);
  assert.deepEqual(f.delays, [2000, 8000, 2000, 8000]);
  for (const { url, opts } of f.calls) {
    assert.equal(url, 'https://api.github.com/repos/serg1210/swarm/actions/runs/49890005069/artifacts?per_page=100&name=github-pages-2');
    assert.equal(opts.redirect, 'error');
    assert.ok(opts.signal instanceof AbortSignal);
    assert.equal(opts.headers.Authorization, 'Bearer fixture');
  }
});

test('Pages never falls back to a prior attempt and bounds missing artifact polling', async () => {
  const f = fixture(page());
  await assert.rejects(f.run(), /not ready/);
  assert.equal(f.calls.length, 6);
  assert.equal(f.delays.length, 5);
  for (const data of [page(item, item), { total_count: 2, artifacts: [item] }, {}, page(null),
    ...[{ id: 41 }, { name: 'github-pages-1' }, { workflow_run: { id: 123 } }, { expired: true },
      { expires_at: '2000-01-01T00:00:00Z' }, { expires_at: undefined }, { size_in_bytes: 0 }]
      .map(row => page({ ...item, ...row }))]) {
    const bad = fixture(data);
    await assert.rejects(bad.run());
    assert.equal(bad.calls.length, 1);
  }
});

test('foreign contexts and malformed identifiers cannot trigger requests', async () => {
  for (const override of [{ GITHUB_REPOSITORY: 'fork/swarm' }, { GITHUB_REF: 'refs/pull/3/head' },
    { GITHUB_RUN_ID: '42/../3' }, { GITHUB_RUN_ATTEMPT: '2&name=x' }, { PAGES_ARTIFACT_ID: '' }, { GH_TOKEN: '' }]) {
    const f = fixture(page(item));
    await assert.rejects(f.run({ ...env, ...override }));
    assert.equal(f.calls.length, 0);
  }
});

test('Pages gates deploy after upload and uses read-only Actions access', () => {
  const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  assert.match(workflow, /^  actions: read$/m);
  assert.match(workflow, /upload-pages-artifact@v3\s+id: upload[\s\S]+steps\.upload\.outputs\.artifact_id[\s\S]+node scripts\/pages-artifact\.mjs\s+- id: deploy\s+uses: actions\/deploy-pages@v4/);
  assert.equal(workflow.match(/github-pages-\$\{\{ github\.run_attempt \}\}/g)?.length, 2);
  assert.doesNotMatch(workflow, /continue-on-error|actions: write/);
});

test('an immediately visible upload still gets a propagation window and a fresh ID check', async () => {
  const f = fixture(page(item), page({ ...item, id: 43 }));
  await assert.rejects(f.run(), /Unexpected/);
  assert.deepEqual(f.delays, [8000]);
  assert.equal(f.calls.length, 2);
});
