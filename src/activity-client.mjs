// Phase 3 rehearsal only. A trusted host supplies consent, endpoint and a
// short-lived pilot credential independently of any checked-out project.
import { agentRoles } from './project.mjs';
import { KINDS } from './progress.mjs';

export const quietMs = 90_000;
const ends = new Set(['submitted', 'held', 'released', 'handoff', 'cancelled', 'stopped']);
const phases = new Set([...KINDS, 'starting', 'planning', 'coding', 'testing', 'reviewing',
  'retry', 'waiting', 'idle', 'handoff', 'cancelled', 'stopped']);
const providers = new Set(['Codex', 'Claude', 'Claude Code', 'Claude Cowork', 'Hermes', 'OpenCode', 'Agent']);
const beat = new Set(['sessionId', 'sequence', 'type', 'at']);
const fields = new Set([...beat, 'v', 'repo', 'project', 'provider', 'task', 'claimId', 'role',
  'id', 'attempt', 'phase', 'check', 'step']);
const positive = n => Number.isSafeInteger(n) && n > 0;
const optional = (s, pattern) => s === undefined || (typeof s === 'string' && pattern.test(s));

// Validate the journal's wire format at both boundaries, including retries.
// Sender, scope grants and approved task check names are checked on ingest.
export function validActivity(e) {
  if (!e || Object.getPrototypeOf(e) !== Object.prototype ||
      typeof e.sessionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(e.sessionId) ||
      !positive(e.sequence) || typeof e.at !== 'string' || !Number.isFinite(Date.parse(e.at)) ||
      new Date(e.at).toISOString() !== e.at) return false;
  if (e.type === 'heartbeat') return Object.keys(e).every(k => beat.has(k));
  return Object.keys(e).every(k => fields.has(k)) && e.v === 1 && e.repo === 'serg1210/swarm' && e.project === 'core' &&
    e.id === e.sessionId + ':' + e.sequence && positive(e.attempt) && providers.has(e.provider) &&
    phases.has(e.phase) && e.type === (ends.has(e.phase) ? 'end' : e.sequence === 1 ? 'start' : 'transition') &&
    optional(e.task, /^core\/[a-z0-9][a-z0-9-]{0,99}$/) && (e.claimId === undefined || positive(e.claimId)) &&
    (e.role === undefined || agentRoles.includes(e.role)) && (e.step === undefined || positive(e.step)) &&
    optional(e.check, /^[\w .:-]{1,80}$/);
}

export function activityClient({ enabled, endpoint, trustedOrigin, credential, fetch = globalThis.fetch } = {}) {
  let url, closed = false;
  if (enabled === true && typeof credential === 'string' && /^\S+$/.test(credential)) {
    const target = new URL(endpoint);
    if (target.protocol !== 'https:' || target.origin !== trustedOrigin || target.username ||
        target.password || target.search || target.hash) throw Error('Untrusted activity endpoint');
    url = target.href;
  }
  const timers = new Set(), pending = new Set();
  async function send(event) {
    if (!url || closed) return;
    if (!validActivity(event)) return 'rejected';
    const controller = new AbortController();
    pending.add(controller);
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', credentials: 'omit', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential },
        body: JSON.stringify(event),
      });
      if (closed || controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) {
        close();
        return 'rejected';
      }
      if ([400, 409, 410, 422].includes(response.status)) return 'rejected';
      if (![200, 201].includes(response.status)) return;
      const { event: ack } = await response.json();
      if (!closed && !controller.signal.aborted && positive(ack?.cursor) && Number.isSafeInteger(ack.acceptedAt) &&
          Object.keys(event).every(k => event[k] === ack[k])) return 'accepted';
    } catch { /* Unconfirmed. The journal will retry this ID. */ }
    finally { clearTimeout(timeout); pending.delete(controller); }
  }
  function watch(journal) {
    if (!url || closed || !journal) return () => {};
    const stop = () => { clearInterval(timer); timers.delete(timer); };
    const timer = setInterval(() => {
      try {
        const pulse = journal.heartbeat();
        if (!pulse) return stop();
        void send(pulse);
      } catch { stop(); }
    }, 30_000);
    timer.unref?.();
    timers.add(timer);
    return stop;
  }
  function close() {
    closed = true;
    for (const timer of timers) clearInterval(timer);
    timers.clear();
    for (const controller of pending) controller.abort();
  }
  return { send, watch, close };
}
