// Run with Node 22 from the evidence branch. No network or signing keys needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyDoc } from '../../src/identity.mjs';
import { parseMarker } from '../../src/board/github.mjs';

const snapshot = JSON.parse(readFileSync(new URL('./handoff-359.json', import.meta.url)));
const { receipt, events, comments, head, work, proof } = snapshot;
const [claim, progress] = comments.map(x => parseMarker(x.body, 'core/issue-359'));
assert.equal(claim.kind, 'claim');
assert.equal(progress.kind, 'progress');
assert.equal(progress.phase, 'submitted');
assert.equal(progress.claimId, comments[0].id);
assert.equal(progress.step, progress.total);
assert.equal(claim.signer.id, receipt.signer.id);
assert.equal(progress.signer.id, receipt.signer.id);
assert.ok(verifyDoc(receipt).ok);
assert.deepEqual(receipt.usage, {});
assert.ok(!verifyDoc({ ...receipt, usage: { costUsd: 1 } }).ok);
assert.equal(receipt.task, 'issue-359');
assert.equal(head.parent, receipt.work);
assert.equal(work.sha, receipt.work);
assert.equal(work.parent, receipt.base);
assert.equal(work.tree, receipt.tree);
assert.equal(proof.tree, receipt.tree);
assert.equal(proof.diff.sha256, receipt.diffSha256);
assert.deepEqual(proof.diff.files.map(x => x.file), ['src/receipt.mjs']);
assert.deepEqual(work.paths, ['src/receipt.mjs']);
assert.deepEqual(head.paths, ['.swarm/receipts/core/issue-359/' + receipt.signer.id + '.json']);
assert.equal(proof.verify.ok, true);
assert.deepEqual(proof.verify.results.map(x => x.outputSha256), receipt.verify.map(x => x.outputSha256));
assert.ok(receipt.verify.length === 2 && receipt.verify.every(x => x.exit === 0));
const sequence = [events[359].created, events[360].created, events[360].closed, events[370].created,
  comments[0].created_at, events[373].created, comments[1].updated_at].map(Date.parse);
const seconds = sequence.slice(1).map((t,i) => (t - sequence[i]) / 1000);
assert.ok(seconds.every(x => x >= 0));
console.log({worker: receipt.signer.id, head: head.sha, seconds});
console.log('Signed handoff verified. Acceptance must be checked separately against main.');
