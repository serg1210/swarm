import { slug, validTask } from './catalog-entries.mjs';
import { createServer } from 'node:http';
import { guidedNames } from './runners/index.mjs';
import { randomBytes } from 'node:crypto';

const origin = 'https://serg1210.github.io';

// The local preview fixes every execution parameter before the browser gets a one-use capability.
export async function pairTask({ repo, ref, runner, login }, start, ttl = 600000) {
  if (!slug(repo) || !validTask(ref) || !guidedNames.includes(runner) || !login) throw Error('Invalid pairing');
  const token = randomBytes(32).toString('hex');
  let used = false, timer;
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
    let body = '';
    try {
      req.setEncoding('utf8');
      for await (const part of req) {
        body += part;
        if (body.length > 1024) return end(413);
      }
      const choice = JSON.parse(body);
      if (choice.repo !== repo || choice.ref !== ref || choice.runner !== runner) return end(409);
    } catch { return end(400); }
    if (used || Date.now() >= expires) return end(410);
    used = true;
    end(202, JSON.stringify({ login }));
    close();
    // Explicit click authorizes a fresh availability, revision, sandbox and quota check.
    try { await start(); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  timer = setTimeout(() => {
    close();
    console.error('Pairing link expired. Run swarm connect again for a new link.');
  }, ttl);
  timer.unref();
  const query = new URLSearchParams({ task: ref, projectKey: repo + '#' + ref.split('/')[0], runner });
  return { url: origin + '/swarm/?' + query + '#pair=' + port + '.' + token, close };
}
