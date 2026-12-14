// The maintainer's pass closes submissions that no longer merge, before spending a review on them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { maintainPass } from '../src/cli.mjs';
import { setProgressSink } from '../src/util.mjs';

setProgressSink(() => {});

function board({ conflicts, retire = async () => ({ where: 'pr' }) }) {
  const calls = { retire: 0, fetch: 0 };
  return {
    calls,
    submissions: async () => [{ id: 7, taskRef: 'core/x', head: 'h', mine: true }],
    conflicts,
    retire: async (sub) => (calls.retire++, retire(sub)),
    fetchSubmission: async () => { calls.fetch++; throw new Error('fetched'); },
  };
}
// The mock stops at fetchSubmission, before any code runs. Skip host sandbox discovery.
const ctx = (b) => ({ board: b, mirror: { projects: [{ id: 'core', review: { quorum: 1 } }] }, config: { sandbox: 'docker' } });

test('a conflicting submission is closed and nothing else is spent on it', async () => {
  const b = board({ conflicts: async () => true });
  const done = await maintainPass(ctx(b), null, {});
  assert.equal(done.conflicting, 1);
  assert.equal(done.reviewed + done.merged + done.closed + done.refused, 0);
  assert.deepEqual(b.calls, { retire: 1, fetch: 0 });
});

test('a dry run, no push access or a submission changed since the check closes nothing', async () => {
  const dry = board({ conflicts: async () => true });
  assert.equal((await maintainPass(ctx(dry), null, { 'dry-run': true })).refused, 1);
  assert.equal(dry.calls.retire, 0);
  for (const answer of [null, false]) {
    const b = board({ conflicts: async () => true, retire: async () => answer });
    const done = await maintainPass(ctx(b), null, {});
    assert.equal(done.conflicting, 0, String(answer));
    assert.equal(done.refused, 1);
    assert.equal(b.calls.fetch, 0, 'nothing else is spent on it in this pass');
  }
});

test('no answer about conflicts, or a board without the check, goes on to the usual merge step', async () => {
  for (const conflicts of [async () => { throw new Error('GitHub returned 502'); }, async () => false, undefined]) {
    const b = board({ conflicts });
    const done = await maintainPass(ctx(b), null, {});
    assert.equal(b.calls.retire, 0);
    assert.equal(b.calls.fetch, 1, 'it went on to re-verify');
    assert.equal(done.refused, 1);
  }
});
