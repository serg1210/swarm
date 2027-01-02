import test from 'node:test';
import assert from 'node:assert/strict';
import { agentRole } from '../../../../src/project.mjs';
import { progressReporter } from '../../../../src/worker.mjs';
import { liveFeed } from '../../../../site/live.mjs';

test('a public role survives a check change without deciding who holds the claim', () => {
  const claim = { ref: 'core/example', id: 1, key: 'worker', who: 'ada', issue: 7 };
  const role = agentRole('QA Engineer', 'Designer');
  assert.equal(role, 'QA Engineer');
  assert.throws(() => agentRole('admin'));
  const calls = [];
  const report = progressReporter({ progress: (_, row) => calls.push(row) }, claim, { runner: 'codex', role });
  report('writing');
  report('checking', { check: 'unit-tests' });
  assert.equal(calls.length, 2);
  for (const update of calls) {
    const doc = { kind: 'progress', task: claim.ref, signer: { id: claim.key }, claimId: claim.id, ...update };
    const body = '<!-- swarm:progress ' + Buffer.from(JSON.stringify(doc)).toString('base64') + ' -->';
    const read = login => liveFeed([{ body, user: { login }, created_at: new Date(0).toISOString() }], { claims: [claim], now: 0 });
    assert.deepEqual(read('other'), []);
    assert.deepEqual(read('ada').map(r => [r.who, r.role, r.agent]), [['ada', role, 'Codex']]);
  }
});
