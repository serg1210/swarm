import { slug, validTask } from './catalog-entries.mjs';
import { createServer } from 'node:http';
import { guidedNames } from './runners/index.mjs';
import { randomBytes } from 'node:crypto';

const origin = 'https://serg1210.github.io';

// The local preview fixes every execution parameter before the browser gets a one-use capability.
export async function pairTask({ repo, ref, runner, login }, start, ttl = 600000) {
  if (!slug(repo) || !validTask(ref) || !guidedNames.includes(runner) || !login) throw Error('Invalid pairing');
  const query = new URLSearchParams({ task: ref, projectKey: repo + '#' + ref.split('/')[0], runner });
  return listen({ login, ttl, once: true, start, address: '?' + query + '#pair=',
    covers: c => c.repo === repo && c.ref === ref && c.runner === runner,
    expired: 'Pairing link expired. Run swarm connect again for a new link.' });
}

// A configured device: one runner, any task `listed` accepts, one start at a time, until the
// terminal closes or the link expires. Every start is still one explicit click in the browser.
export async function pairDevice({ runner, login, listed }, start, ttl = 8 * 3600000) {
  if (!guidedNames.includes(runner) || !login || typeof listed !== 'function') throw Error('Invalid pairing');
  return listen({ login, ttl, once: false, start, address: '?' + new URLSearchParams({ runner }) + '#device=',
    covers: c => slug(c.repo) && validTask(c.ref) && c.runner === runner && listed(c) === true,
    expired: 'Device link expired. Run swarm connect again for a new link.' });
}

async function listen({ login, ttl, once, start, address, covers, expired }) {
  const token = randomBytes(32).toString('hex');
  let used = false, busy = false, timer;
  const expires = Date.now() + ttl;
  const close = () => {
    clearTimeout(timer);
    server.close();
    server.closeIdleConnections();
  };
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, async (req, res) => {
    const end = (status, body = '') => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Connection: 'close' });
      res.end(body);
    };
    if (req.headers.origin !== origin || req.headers.host !== '127.0.0.1:' + port || req.url !== '/start') return end(403);
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      return end(204);
    }
    if (req.method !== 'POST' || req.headers.authorization !== 'Bearer ' + token ||
        req.headers['content-type'] !== 'application/json') return end(403);
    let body = '', choice;
    try {
      req.setEncoding('utf8');
      for await (const part of req) {
        body += part;
        if (body.length > 1024) return end(413);
      }
      choice = JSON.parse(body);
      if (!covers(choice)) return end(409);
    } catch { return end(400); }
    if (used || Date.now() >= expires) return end(410);
    if (busy) return end(423); // one run at a time: a second click never spends quota in parallel
    used = once;
    busy = true;
    end(202, JSON.stringify({ login }));
    if (once) close();
    // Explicit click authorizes a fresh availability, revision, sandbox and quota check.
    try { await start({ repo: choice.repo, ref: choice.ref, runner: choice.runner }); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
    finally { busy = false; }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  timer = setTimeout(() => {
    close();
    console.error(expired);
  }, ttl);
  timer.unref();
  return { url: origin + '/swarm/' + address + port + '.' + token, close };
}
