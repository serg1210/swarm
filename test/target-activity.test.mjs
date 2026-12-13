import test from 'node:test';
import assert from 'node:assert/strict';
import { pageForReuse, projectRows } from '../site/activity.mjs';

test("Isolate claims, pull requests and receipts by repository", async () => {
  const api = await import('../site/target-activity.mjs');
  const a={repo:'ACME/Lib',ref:'core/fix',n:1}, b={...a,repo:'other/lib'}, old={ref:a.ref,n:1};
  const rows=Object.freeze([a,b,old,null,{...a,ref:'core2/fix'},{...a,ref:'core/a/b'}]);
  assert.deepEqual(api.activityFor({repo:'acme/lib',project:'core'},rows),[a]);
  assert.deepEqual(api.activityFor({repo:'serg1210/swarm',project:'core'},rows),[old]);
});

test('mixed-case API coordinates retain the selected repository and reject other destinations', () => {
  const repo = 'org/app';
  const time = new Date().toISOString();
  const comment = { id: 10, created_at: time, updated_at: time, body: '<!-- swarm:claim e30= -->' };
  const urls = ['https://api.github.com/repos/Org/App/issues/7', 'https://api.github.com/repos/other/app/issues/7',
    'https://api.github.com.example/repos/org/app/issues/7', 'https://api.github.com/repos/org/app/issues/7?other=1'];
  const rows = pageForReuse('comments', urls.map((issue_url, i) => ({ ...comment, issue_url, id: 10 + i })), repo);
  assert.deepEqual(projectRows('comments', rows, repo).map(c => c.html_url), ['https://github.com/org/app/issues/7#issuecomment-10']);
  const fork = { number: 7, state: 'open', created_at: time, head: { repo: { full_name: 'helper/fork' } },
    base: { repo: { full_name: 'Org/App' } } };
  assert.equal(projectRows('pulls', [fork], repo)[0].html_url, 'https://github.com/org/app/pull/7');
  assert.throws(() => pageForReuse('pulls', [fork], 'other/app'), /Unexpected PR destination/);
});
