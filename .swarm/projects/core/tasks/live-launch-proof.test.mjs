import test from 'node:test';
import assert from 'node:assert/strict';
import * as join from '../../../../site/join-confirm.mjs';
import { readFileSync } from 'node:fs';

test('the selected run needs current task progress rather than a reservation', () => {
  assert.equal(typeof join.hasRunProgress, 'function');
  const now = Date.UTC(2027, 0, 2);
  const pending = { repo: 'org/app', ref: 'core/fix', login: 'sam', sentAt: now - 30000, claimId: 4 };
  const good = { repo: 'Org/App', ref: pending.ref, who: 'Sam', phase: 'writing',
    at: new Date(pending.sentAt).toISOString(), claimId: 4 };
  const valid = delta => join.hasRunProgress(pending, [{ ...good, ...delta }], now);
  for (const phase of ['writing','checking','reviewing']) assert.equal(valid({ phase }), true);
  for (const delta of [{ who: 'Pat' }, { direct: true }, { ref: 'core/other' }, { claimId: 2 },
    { repo: 'other/app' }, { at: 'bad' }, { at: new Date(now + 1).toISOString() },
    { at: new Date(pending.sentAt - 1).toISOString() }, { phase: 'claimed' }, { phase: 'released' },
    { phase: 'submitted' }, { phase: 'held' }]) assert.equal(valid(delta), false, JSON.stringify(delta));
  assert.equal(join.hasRunProgress(pending, [good], pending.sentAt + 900000), false);
  assert.equal(join.hasRunProgress(pending, [], now), false);
  const page = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');
  assert.match(page, /function confirmLaunch\b[\s\S]*?hasRunProgress\s*\(/);
});
