import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openActivityJournal } from '../src/activity-journal.mjs';
import { openActivityStore } from '../src/activity-ingest.mjs';
import { createActivityStream } from '../site/activity-stream.mjs';
import { auditRecovery } from '../src/activity-audit.mjs';

// Seconds after 05:02:31 UTC on Jan 2, 2027. The GitHub-only tab missed ten
// of these eighteen intermediate changes. All three agents shared one login.
const traces = [
  [[0,239,296,310,316,354], 'ctctrs'],
  [[11,162,189,191,233,266,318,319,329,335], 'ctctctctrs'],
  [[22,245,275,306,333,335,344,356], 'ctctctrs'],
];
const phases = { c: 'coding', t: 'testing', r: 'reviewing', s: 'stopped' };

test('Phase 2 direct traces survive restart and a missed SSE window under one contributor', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'swarm-traces-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let clock = Date.UTC(2027, 0, 2);
  const now = () => clock;
  const scope = { repo: 'serg1210/swarm', project: 'core' };
  const grants = new Map();
  const config = { file: join(dir, 'pilot.json'), verify: token => grants.get(token), enabled: true, now };
  const store = openActivityStore(config);
  const timeline = traces.flatMap(([seconds, labels], i) => {
    const journal = openActivityJournal({ dir, now, ...scope, provider: 'Codex', authorized: true });
    const token = 'test-' + i;
    grants.set(token, { ...scope, sessionId: journal.sessionId, who: 'ada', expiresAt: clock + 600_000 });
    return seconds.map((sec, index) => ({ sec, token, journal, phase: phases[labels[index]] }));
  }).sort((a, b) => a.sec - b.sec);
  const expected = [];
  for (const { sec, token, journal, phase } of timeline) {
    clock = Date.UTC(2027, 0, 2) + sec * 1000;
    const event = journal.record(phase);
    expected.push(event.id);
    assert.equal((await store.accept(event, token)).status, 201);
  }
  assert.equal(expected.length, 24);
  const restarted = openActivityStore(config);
  let source;
  class Source {
    constructor() { source = this; }
    addEventListener() {}
    close() {}
  }
  const first = restarted.snapshot().events.slice(0, 3);
  const reader = createActivityStream({ enabled: true, now, baseURL: 'https://pilot.invalid', Source,
    fetcher: async () => Response.json({ cursor: 3, events: first }) });
  t.after(() => reader.stop());
  await reader.start();
  source.onopen();
  const tail = restarted.replay(3);
  assert.equal(tail.reset, false);
  for (const event of tail.events) {
    const frame = { lastEventId: String(event.cursor), data: JSON.stringify(event) };
    source.onmessage(frame);
    source.onmessage(frame);
  }
  const { events, active, cursor } = reader.view();
  assert.equal(cursor, 24);
  assert.equal(active.length, 0);
  assert.equal(new Set(events.map(e => e.who)).size, 1);
  assert.equal(new Set(events.map(e => e.sessionId)).size, 3);
  assert.equal(events.filter(e => e.type === 'transition').length, 18);
  assert.equal(auditRecovery({ synchronized: true, expected, recovered: events.map(e => e.id),
    reconnectedAt: clock, caughtUpAt: clock }).passed, true);
});
