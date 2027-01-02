// Isolated pilot rehearsal. Only the read side listens on an ephemeral loopback
// port. The writer uses an injected transport and synthetic, session-bound grants.
import { test, expect } from 'playwright/test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openActivityJournal } from '../../src/activity-journal.mjs';
import { openActivityStore } from '../../src/activity-ingest.mjs';
import { activityClient } from '../../src/activity-client.mjs';
import { auditDelivery, auditRecovery } from '../../src/activity-audit.mjs';

const pageHtml = `<!doctype html><meta name="viewport" content="width=device-width">
<title>Local activity rehearsal</title><main><h1>Swarm core</h1><output></output><ol></ol></main>
<script type="module">
import { createActivityStream } from './activity-stream.mjs';
const receipts = [], renders = [], connections = [];
let connected = false;
const history = document.querySelector('ol');
const seen = new Set();
const reader = createActivityStream({ enabled: true, baseURL: location.origin, onChange(view) {
  if (view.connected && !connected) connections.push(Date.now());
  connected = view.connected;
  document.querySelector('output').textContent = view.active.length + ' working';
  for (const event of view.events) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    receipts.push({id:event.id, client:'browser', at:Date.now()});
    const row = document.createElement('li');
    row.textContent = '@' + event.who + ' · ' + event.phase + (event.check ? ' · ' + event.check : '');
    history.append(row);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (row.isConnected && row.getClientRects().length && !document.hidden) {
        renders.push({id:event.id,client:'browser',at:Date.now(),visible:true});
      }
    }));
  }
}});
window.pilot = {reader, receipts, renders, connections};
reader.start();
</script>`;

// The snapshot and replay calls share a single writer. No yield between
// reading the replay boundary and subscribing to subsequent commits.
function loopback(store) {
  const peers = new Set(), requests = [];
  const write = (res, event) => res.write('id: ' + event.cursor + '\ndata: ' + JSON.stringify(event) + '\n\n');
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (url.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(pageHtml);
    if (/^\/[a-z-]+\.mjs$/.test(url.pathname)) {
      const file = new URL('../../site' + url.pathname, import.meta.url);
      return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(readFileSync(file));
    }
    if (url.pathname === '/snapshot') {
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(store.snapshot()));
    }
    if (url.pathname !== '/events') return res.writeHead(404).end();
    const after = Number(req.headers['last-event-id'] || url.searchParams.get('after'));
    requests.push(after);
    const replay = store.replay(after);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': open\n\n');
    if (replay.reset) return res.end('event: reset\ndata: {}\n\n');
    for (const event of replay.events) write(res, event);
    peers.add(res);
    res.on('close', () => peers.delete(res));
  });
  return {
    server, requests,
    publish(event) { for (const res of peers) write(res, event); },
    disconnect() { for (const res of peers) res.end(); peers.clear(); },
  };
}

test('a live pilot reconnects after rapid checks without duplicate rows or a revived session', async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), 'swarm-pilot-'));
  const scope = { repo: 'serg1210/swarm', project: 'core', task: 'core/example', claimId: 42 };
  const checks = ['unit-tests', 'task-1'];
  const journal = openActivityJournal({ ...scope, checks, provider: 'Codex', role: 'QA Engineer', dir, authorized: true });
  const grant = { ...scope, who: 'ada', checks, sessionId: journal.sessionId, expiresAt: Date.now() + 60_000 };
  const store = openActivityStore({ file: join(dir, 'store.json'), enabled: true,
    verify: credential => credential === 'synthetic' ? grant : null });
  const feed = loopback(store);
  const accepted = [], emissions = [];
  const client = activityClient({
    enabled: true, endpoint: 'https://pilot.invalid/events', trustedOrigin: 'https://pilot.invalid',
    credential: 'synthetic', fetch: async (url, options) => {
      const auth = new Headers(options.headers).get('authorization');
      const result = await store.accept(JSON.parse(options.body), auth?.replace(/^Bearer /, ''));
      if (result.status === 201) {
        accepted.push(result.event);
        feed.publish(result.event);
      }
      return Response.json(result, { status: result.status });
    },
  });
  async function send(phase, fields = {}, connected = true) {
    const event = journal.record(phase, fields);
    emissions.push({ id: event.id, type: event.type, provider: 'Codex', host: 'cli', at: event.at,
      clients: [{ id: 'browser', connected, visible: true }] });
    await journal.flush(e => client.send(e));
    expect(journal.replay(event.sequence - 1)[0].status).toBe('accepted');
    return event;
  }
  try {
    feed.server.listen(0, '127.0.0.1');
    await once(feed.server, 'listening');
    await page.goto('http://127.0.0.1:' + feed.server.address().port);
    await page.waitForFunction(() => window.pilot?.reader.view().connected);
    await send('writing', { step: 2 });
    await expect(page.locator('output')).toHaveText('1 working');
    await send('checking', { step: 3, check: checks[0] });
    await send('checking', { step: 4, check: checks[1] });
    await page.waitForFunction(() => window.pilot.renders.length === 3);
    feed.publish(accepted[2]);
    feed.disconnect();
    const disconnectedAt = Date.now();
    await send('failed', { step: 4, check: checks[1] }, false);
    await send('released', { step: 4 }, false);
    await page.waitForFunction(() => window.pilot.renders.length >= 5 && window.pilot.reader.view().connected);
    expect(feed.requests).toContain(3);
    feed.publish(accepted[0]);
    await expect(page.locator('output')).toHaveText('0 working');
    await expect(page.locator('li')).toHaveText([
      '@ada · writing', '@ada · checking · unit-tests', '@ada · checking · task-1',
      '@ada · failed · task-1', '@ada · released',
    ]);
    const { receipts, renders, connections } = await page.evaluate(() => ({
      receipts: window.pilot.receipts, renders: window.pilot.renders, connections: window.pilot.connections,
    }));
    const delivery = auditDelivery({ synchronized: true, emissions, accepted, receipts, renders });
    expect(delivery.eligible).toBe(3);
    expect(delivery.onTime).toBe(3);
    expect(connections.length).toBeGreaterThanOrEqual(2);
    const reconnectedAt = connections[1];
    const recovery = auditRecovery({ synchronized: true, expected: emissions.map(e => e.id),
      recovered: renders.map(e => e.id), reconnectedAt, caughtUpAt: renders.at(-1).at });
    expect(recovery.passed).toBe(true);
    const timings = { delivery, recovery, reconnectMs: reconnectedAt - disconnectedAt,
      connectedRenderMs: renders.slice(0, 3).map((r, i) => r.at - Date.parse(emissions[i].at)) };
    await test.info().attach('activity timings', { body: JSON.stringify(timings), contentType: 'application/json' });
  } finally {
    client.close();
    await page.close();
    feed.disconnect();
    feed.server.closeAllConnections();
    feed.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
