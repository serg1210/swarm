// Optional reader for the core pilot. No connection is made by importing this
// module, and it has no access to the host's credentials or mutation APIs.
const QUIET = 90_000, RETENTION = 86_400_000;
const ended = new Set(['submitted', 'released', 'held', 'stopped', 'handoff', 'cancelled', 'merged', 'closed']);
const inactive = new Set(['waiting', 'idle', 'claimed']);
const positive = n => Number.isSafeInteger(n) && n > 0;
const key = e => e.claimId ? 'claim:' + e.claimId : 'direct:' + e.sessionId;
const time = e => Math.min(Date.parse(e.at), e.acceptedAt);
const validTime = e => typeof e.at === 'string' && Number.isFinite(Date.parse(e.at)) &&
  new Date(e.at).toISOString() === e.at && Number.isSafeInteger(e.acceptedAt) && e.acceptedAt >= 0;

function endpoint(baseURL) {
  const url = new URL(baseURL);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) throw Error('Invalid pilot endpoint');
  return url.href.replace(/\/$/, '');
}

function validate(e, repo, project) {
  if (!positive(e?.cursor) || !positive(e.sequence) || !validTime(e) ||
      typeof e.sessionId !== 'string' || !e.sessionId || typeof e.who !== 'string' || !e.who ||
      (e.repo != null && e.repo !== repo) || (e.project != null && e.project !== project)) throw Error('Invalid event');
  if (e.type === 'heartbeat') return;
  if (e.v !== 1 || e.repo !== repo || e.project !== project ||
      !['start', 'transition', 'end'].includes(e.type) || typeof e.phase !== 'string' ||
      ended.has(e.phase) !== (e.type === 'end') ||
      e.id !== e.sessionId + ':' + e.sequence || (e.claimId != null && !positive(e.claimId)) ||
      (e.task != null && !e.task.startsWith(project + '/'))) throw Error('Invalid transition');
}

function empty() {
  return { cursor: 0, events: new Map(), latest: new Map(), seen: new Map() };
}

// The project cursor orders transport, not work. A late transition belongs
// in history without replacing a newer phase or renewing its lease.
function apply(state, e) {
  const previous = state.latest.get(e.sessionId);
  if (previous && (previous.who !== e.who || (e.type !== 'heartbeat' && key(previous) !== key(e)))) {
    throw Error('Session identity changed');
  }
  state.cursor = e.cursor;
  if (e.type === 'heartbeat') {
    if (previous && previous.sequence === e.sequence && previous.type !== 'end') {
      state.seen.set(e.sessionId, Math.max(state.seen.get(e.sessionId), time(e)));
    }
    return;
  }
  if (state.events.has(e.id)) return;
  state.events.set(e.id, Object.freeze(e));
  if (previous && (previous.type === 'end' || previous.sequence >= e.sequence)) return;
  state.latest.set(e.sessionId, e);
  state.seen.set(e.sessionId, time(e));
}

// Preserve the interleaving of different sessions while backfilling each
// session's own slots in sequence order. Never use this order to resume SSE.
function history(state) {
  const rows = [...state.events.values()], sessions = new Map();
  for (const e of rows) {
    if (!sessions.has(e.sessionId)) sessions.set(e.sessionId, []);
    sessions.get(e.sessionId).push(e);
  }
  for (const group of sessions.values()) group.sort((a, b) => b.sequence - a.sequence);
  return rows.map(e => sessions.get(e.sessionId).pop());
}

/**
 * reconcile(rows) receives the caller's latest verified GitHub projection,
 * including PR/merge and release markers, already scoped and aged by GitHub
 * rules. Pass null for an unavailable feed. Match claim IDs or an explicitly
 * linked direct session, never the contributor name alone.
 */
export function createActivityStream({ enabled = false, baseURL, repo = 'serg1210/swarm', project = 'core',
  now = Date.now, onChange = () => {}, fetcher = globalThis.fetch, Source = globalThis.EventSource } = {}) {
  let state = empty(), running = false, connected = false, gap = false, lastSync = null;
  let stream, controller, retry, expiry, base, github = null, backoff = 1000;
  const finals = new Map();

  function view() {
    const clock = now(), active = new Map();
    let next = Infinity;
    const known = new Map();
    for (const [k, at] of finals) if (at + RETENTION <= clock) finals.delete(k);
    for (const [id, e] of state.events) {
      const expires = e.acceptedAt + RETENTION;
      if (expires <= clock) state.events.delete(id);
      else next = Math.min(next, expires);
    }
    for (const [id, e] of state.latest) {
      const k = key(e), seen = state.seen.get(id);
      if (!state.events.has(e.id)) {
        state.latest.delete(id);
        state.seen.delete(id);
        continue;
      }
      known.set(k, Math.max(known.get(k) ?? 0, seen));
      if (e.type === 'end') finals.set(k, e.acceptedAt);
      if (seen > clock || seen + QUIET <= clock || finals.has(k) || inactive.has(e.phase)) continue;
      next = Math.min(next, seen + QUIET);
      if (connected && (!active.has(k) || seen > state.seen.get(active.get(k).sessionId))) active.set(k, e);
    }
    for (const e of github ?? []) {
      const k = key(e), at = Date.parse(e.at);
      if (!Number.isFinite(at) || at > clock || at + RETENTION <= clock) continue;
      if (ended.has(e.phase)) finals.set(k, at);
      // A GitHub-only session uses the existing reader's cadence. For a
      // mirrored session a stale comment cannot resurrect a quiet worker.
      if (finals.has(k) || inactive.has(e.phase) || active.has(k)) continue;
      if (known.has(k) && clock >= known.get(k) + QUIET && at <= known.get(k)) continue;
      active.set(k, e);
    }
    for (const k of finals.keys()) active.delete(k);
    clearTimeout(expiry);
    if (running && Number.isFinite(next)) {
      expiry = setTimeout(notify, next - clock);
      expiry.unref?.();
    }
    return { cursor: state.cursor, events: history(state), active: [...active.values()], connected,
      available: connected || github !== null, lastSync, gap };
  }
  function notify() { onChange(view()); }
  function reconcile(rows) {
    github = Array.isArray(rows) ? rows.filter(e => e && (positive(e.claimId) || e.sessionId) &&
      (!e.repo || (typeof e.repo === 'string' && e.repo.toLowerCase() === repo)) && (!e.project || e.project === project)) : null;
    notify();
  }
  function disconnect() {
    controller?.abort();
    controller = undefined;
    stream?.close();
    stream = undefined;
    connected = false;
    clearTimeout(retry);
  }
  function later(reset) {
    disconnect();
    if (!running) return;
    retry = setTimeout(() => reset ? snapshot() : subscribe(), backoff);
    retry.unref?.();
    backoff = Math.min(backoff * 2, 30_000);
    notify();
  }
  function subscribe() {
    if (!running) return;
    let source;
    try { source = new Source(base + '/events?after=' + state.cursor); }
    catch { return later(false); }
    stream = source;
    source.onopen = () => {
      if (stream !== source) return;
      connected = true;
      backoff = 1000;
      notify();
    };
    source.onerror = () => { if (stream === source) later(false); };
    const reset = () => {
      if (stream !== source) return;
      gap = true;
      disconnect();
      notify();
      if (running) void snapshot();
    };
    source.addEventListener('reset', reset);
    source.onmessage = message => {
      if (stream !== source) return;
      try {
        const e = JSON.parse(message.data);
        validate(e, repo, project);
        if (message.lastEventId !== String(e.cursor)) throw Error('Invalid cursor');
        if (e.cursor <= state.cursor) return;
        if (e.cursor !== state.cursor + 1) return reset();
        apply(state, e);
      } catch { return reset(); }
      lastSync = now();
      notify();
    };
  }
  async function snapshot() {
    const request = controller = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10_000);
    try {
      const response = await fetcher(base + '/snapshot', { cache: 'no-store', credentials: 'omit',
        redirect: 'error', signal: request.signal });
      if (!response.ok) throw Error('Snapshot unavailable');
      const body = await response.json();
      if (request !== controller || !running) return;
      if (!Number.isSafeInteger(body.cursor) || body.cursor < state.cursor || !Array.isArray(body.events)) {
        throw Error('Stale snapshot');
      }
      const next = empty();
      // Retention and heartbeat coalescing can leave gaps inside a snapshot.
      for (const e of body.events) {
        validate(e, repo, project);
        if (e.cursor <= next.cursor || e.cursor > body.cursor) throw Error('Unordered snapshot');
        apply(next, e);
      }
      next.cursor = body.cursor;
      state = next;
      lastSync = now();
      subscribe();
    } catch {
      if (request === controller) later(true);
    } finally {
      clearTimeout(timeout);
    }
  }
  async function start() {
    if (enabled !== true || running) return;
    base = endpoint(baseURL);
    running = true;
    await snapshot();
  }
  function stop() {
    running = false;
    disconnect();
    clearTimeout(expiry);
    notify();
  }
  return { start, stop, reconcile, view };
}
