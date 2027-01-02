// A single-writer store for a private Swarm core rehearsal. No listener is
// opened here. A trusted adapter verifies short-lived grants on every write.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { quietMs, validActivity } from './activity-client.mjs';

const day = 86_400_000;
const login = who => typeof who === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(who);
const counter = n => Number.isSafeInteger(n) && n >= 0;
const heartbeat = e => e.type === 'heartbeat';

function load(file) {
  let state;
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return { cursor: 0, events: [] };
    throw error;
  }
  if (!counter(state.cursor) || !Array.isArray(state.events)) throw Error('Invalid pilot snapshot');
  let previous = 0;
  for (const { cursor, acceptedAt, who, ...event } of state.events) {
    if (!counter(cursor) || cursor <= previous || cursor > state.cursor || !counter(acceptedAt) ||
        !login(who) || !validActivity(event)) throw Error('Invalid stored activity');
    previous = cursor;
  }
  return { cursor: state.cursor, events: state.events };
}

function persist(file, state) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = file + '.' + randomUUID();
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(state)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temp, file);
    const parent = fs.openSync(dir, 'r');
    try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
  } finally { fs.rmSync(temp, { force: true }); }
}

export function openActivityStore({ file, verify, now = Date.now, enabled, perMinute = 60 } = {}) {
  if (!file || typeof verify !== 'function' || !counter(perMinute) || !perMinute) throw Error('Invalid pilot configuration');
  let state = load(file);
  const requests = new Map();

  // Expire on read as well as write. The host should call sweep on an idle
  // schedule too. A failed write cannot advance the visible cursor.
  function commit(next) {
    persist(file, next);
    state = next;
  }
  function sweep() {
    const time = now();
    if (!counter(time)) throw Error('Invalid service clock');
    const events = state.events.filter(e => time - e.acceptedAt < day);
    if (events.length !== state.events.length) commit({ cursor: state.cursor, events });
    return time;
  }
  function snapshot() {
    sweep();
    return structuredClone(state);
  }
  function replay(after) {
    const { cursor, events } = snapshot();
    const tail = events.filter(e => e.cursor > after);
    // Retention or a coalesced pulse can leave holes. A partial tail is
    // never evidence that the browser received the entire interval.
    const reset = !counter(after) || after > cursor || tail.length !== cursor - after;
    return { cursor, events: reset ? events : tail, reset };
  }
  function limited(who, time) {
    for (const [key, times] of requests) if (times.at(-1) <= time - 60_000) requests.delete(key);
    const recent = (requests.get(who) || []).filter(t => t > time - 60_000);
    if (recent.length >= perMinute) return true;
    requests.set(who, [...recent, time]);
    return false;
  }

  async function accept(input, credential) {
    if (enabled !== true) return { status: 403 };
    if (typeof credential !== 'string' || !credential) return { status: 401 };
    if (!validActivity(input)) return { status: 400 };
    const e = { ...input };
    let grant;
    try { grant = await verify(credential); }
    catch { return { status: 503 }; }
    // All mutations after the asynchronous verifier run synchronously.
    try {
      const time = sweep();
      if (!grant || !login(grant.who) || !counter(grant.expiresAt) || grant.expiresAt <= time) return { status: 401 };
      const who = grant.who;
      if (limited(who.toLowerCase(), time)) return { status: 429 };
      if (grant.repo !== 'serg1210/swarm' || grant.project !== 'core' || grant.sessionId !== e.sessionId) return { status: 403 };
      const at = Date.parse(e.at);
      if (at > time + 5000 || time - at >= day) return { status: 410 };
      const session = state.events.filter(row => row.sessionId === e.sessionId);
      const pulses = session.filter(heartbeat);
      const history = session.filter(row => !heartbeat(row));
      const head = history.reduce((best, row) => !best || row.sequence > best.sequence ? row : best, null);
      const scope = heartbeat(e) ? head : e;
      if (!scope || grant.task !== scope.task || grant.claimId !== scope.claimId ||
          (e.check !== undefined && !(Array.isArray(grant.checks) && grant.checks.includes(e.check))) ||
          session.some(row => row.who !== who) || (head && (head.task !== scope.task || head.claimId !== scope.claimId ||
            head.provider !== scope.provider || head.role !== scope.role))) return { status: 403 };
      const prior = heartbeat(e) ? pulses.at(-1) : history.find(row => row.sequence === e.sequence);
      if (prior) {
        const { cursor, acceptedAt, who: author, ...record } = prior;
        if (isDeepStrictEqual(e, record)) return { status: 200, event: { ...prior } };
        if (!heartbeat(e) || at <= Date.parse(prior.at)) return { status: 409 };
      }
      if (heartbeat(e)) {
        if (time - at >= quietMs || e.sequence !== head.sequence || head.type === 'end' ||
            at < Date.parse(head.at)) return { status: 409 };
      } else if (head && ((head.type === 'end' && e.sequence > head.sequence) ||
          (e.type === 'end' && e.sequence < head.sequence))) return { status: 409 };

      const retained = heartbeat(e) ? state.events.filter(row => !heartbeat(row) || row.sessionId !== e.sessionId) : state.events;
      if (retained.length >= 10_000 || !counter(state.cursor + 1)) return { status: 503 };
      const event = { ...e, who, cursor: state.cursor + 1, acceptedAt: time };
      commit({ cursor: event.cursor, events: [...retained, event] });
      return { status: 201, event: { ...event } };
    } catch { return { status: 503 }; }
  }

  return { accept, snapshot, replay, sweep };
}
