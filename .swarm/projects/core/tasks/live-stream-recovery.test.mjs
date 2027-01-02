import test from 'node:test';
import assert from 'node:assert/strict';
import { createActivityStream } from '../../../../site/activity-stream.mjs';

test('snapshot during a same-second shutdown cannot bring back an earlier phase', async t => {
  let connection;
  class Source {
    constructor(url) { connection = this; this.url = url; }
    addEventListener() {}
    close() {}
  }
  const sessionId = '00000000-0000-4000-8000-000000000001';
  const now = Date.now();
  const events = ['coding', 'testing', 'stopped'].map((phase, i) => ({
    v: 1, repo: 'serg1210/swarm', project: 'core', sessionId, who: 'ada', provider: 'Codex',
    id: sessionId + ':' + (i + 1), sequence: i + 1, cursor: i + 1, attempt: 1,
    type: ['start', 'transition', 'end'][i], phase, acceptedAt: now, at: new Date(now).toISOString(),
  }));
  const reader = createActivityStream({ enabled: true, baseURL: 'https://pilot.invalid', Source,
    fetcher: async () => Response.json({ cursor: 3, events }) });
  t.after(() => reader.stop());
  await reader.start();
  assert.equal(new URL(connection.url).searchParams.get('after'), '3');
  connection.onopen();
  connection.onmessage({ lastEventId: '1', data: JSON.stringify(events[0]) });
  assert.equal(reader.view().cursor, 3);
  assert.equal(reader.view().active.length, 0);
  assert.deepEqual(reader.view().events.map(e => e.phase), ['coding', 'testing', 'stopped']);
});
