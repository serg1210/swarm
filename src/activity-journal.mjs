// Private, per-session outbox. Hosts opt in after authorizing the work. No
// network transport is installed here. GitHub is only a latest-state mirror.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { SWARM_HOME } from './util.mjs';
import { KINDS } from './progress.mjs';

const phases = new Set([...KINDS, 'starting', 'planning', 'coding', 'testing', 'reviewing',
  'retry', 'waiting', 'idle', 'handoff', 'cancelled', 'stopped']);
const ends = new Set(['submitted', 'held', 'released', 'handoff', 'cancelled', 'stopped']);
const roles = new Set(['Product Manager', 'Software Engineer', 'QA Engineer', 'Code Reviewer',
  'Architect', 'Designer', 'Researcher', 'Marketer', 'Technical Writer']);
const providers = new Set(['Codex', 'Claude', 'Claude Code', 'Claude Cowork', 'Hermes', 'OpenCode', 'Agent']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const delivery = new Set(['queued', 'accepted', 'rejected', 'expired', 'dropped']);
const positive = n => Number.isSafeInteger(n) && n > 0;
const slug = s => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(s);

// Only approved task metadata and numeric progress can reach an event. Never
// persist user-supplied status, error text, login, local session handle or key.
function scopeFor({ repo, project, task, claimId, provider, role }) {
  if (typeof repo !== 'string' || !/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(repo) || !slug(project)) return;
  if (task != null && (typeof task !== 'string' || !task.startsWith(project + '/') ||
      !slug(task.slice(project.length + 1)))) return;
  const label = [...providers].find(p => p.toLowerCase() === String(provider).toLowerCase()) || 'Agent';
  return { repo: repo.toLowerCase(), project, ...(task && { task }), ...(positive(claimId) && { claimId }),
    provider: label, ...(roles.has(role) && { role }) };
}

/**
 * One writer per public session. Reopen with the returned UUID and same scope,
 * never with a shell control token. Each synchronous mutation reloads the last
 * committed state, including after an asynchronous transport acknowledgement.
 * replay(after) returns retained rows with local delivery status. A caller can
 * inspect dropped, expired and failed writes via stats(), even after overflow.
 */
export function openActivityJournal(options = {}) {
  const { authorized, preview, dryRun, offline, resume, sessionId = randomUUID(),
    dir = path.join(SWARM_HOME, 'activity'), now = Date.now, checks = [],
    capacity = 256, maxSessions = 256, ttlMs = 86_400_000, maxAttempts = 5 } = options;
  if (authorized !== true || preview || dryRun || offline || typeof sessionId !== 'string' ||
      !uuid.test(sessionId) || !positive(capacity) || capacity > 4096 || !positive(ttlMs) ||
      !positive(maxSessions) || !positive(maxAttempts) || maxAttempts > 20 || !Array.isArray(checks)) return;
  const scope = scopeFor(options);
  if (!scope) return;
  const file = path.join(dir, sessionId + '.json');
  const allowed = new Set(checks.filter(s => typeof s === 'string' && /^[\w .:-]{1,80}$/.test(s)));
  let writeErrors = 0, flushing, opened = resume === true;

  function eventFor(phase, sequence, attempt, check, step, at) {
    return { v: 1, ...scope, sessionId, id: sessionId + ':' + sequence,
      sequence, attempt, type: ends.has(phase) ? 'end' : sequence === 1 ? 'start' : 'transition',
      phase, ...(check && { check }), ...(step && { step }), at };
  }

  // Fail closed on malformed state. Never forward a field injected into a
  // local JSON file, or renumber the retained tail after a restart.
  function validRow(row, sequence) {
    const { phase, attempt, check, step, at } = row.event;
    return delivery.has(row.status) && Number.isSafeInteger(row.attempts) && row.attempts >= 0 &&
      phases.has(phase) && positive(attempt) && (check === undefined || allowed.has(check)) &&
      (step === undefined || positive(step)) && new Date(at).toISOString() === at &&
      JSON.stringify(row.event) === JSON.stringify(eventFor(phase, sequence, attempt, check, step, at));
  }

  function read() {
    let state;
    try { state = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT' || opened) throw error;
      return { scope, sequence: 0, dropped: 0, expired: 0, events: [] };
    }
    const { sequence, events } = state;
    if (JSON.stringify(state.scope) !== JSON.stringify(scope) || !Array.isArray(events) ||
        !positive(sequence) || !events.length || events.length > sequence || events.length > 4096 ||
        !events.every((row, i) => validRow(row, sequence - events.length + i + 1) &&
          (i === events.length - 1 || !ends.has(row.event.phase)))) throw Error('Invalid activity journal');
    opened = true;
    return state;
  }

  function save(state) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!opened) {
      // Bound total local history without evicting a fresh, unacknowledged run.
      // Under pressure retire only journals beyond the retention window.
      const files = fs.readdirSync(dir).filter(name => name.endsWith('.json') && uuid.test(name.slice(0, -5)));
      let count = files.length;
      for (const name of files) {
        if (count < maxSessions) break;
        const old = path.join(dir, name);
        if (Date.now() - fs.statSync(old).mtimeMs >= 86_400_000) {
          fs.rmSync(old, { force: true });
          count--;
        }
      }
      if (count >= maxSessions) throw Error('Activity storage full');
    }
    const temp = file + '.' + randomUUID();
    try {
      fs.writeFileSync(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temp, file);
      opened = true;
    } finally { fs.rmSync(temp, { force: true }); }
  }

  function update(change) {
    try {
      const state = read(), time = now();
      let dirty = false;
      for (const row of state.events) {
        if (row.status === 'queued' && time - Date.parse(row.event.at) >= ttlMs) {
          row.status = 'expired';
          state.expired++;
          dirty = true;
        }
      }
      const result = change(state, time, () => { dirty = true; });
      if (dirty) save(state);
      return result;
    } catch {
      // No delivery claim on a corrupt file, mismatched scope or disk error.
      writeErrors++;
      return undefined;
    }
  }

  function record(phase, fields = {}) {
    return update((state, time, changed) => {
      const last = state.events.at(-1)?.event;
      if (last && ends.has(last.phase)) return;
      if (phase === 'heartbeat' ? !last : !phases.has(phase)) return;
      const attempt = positive(fields.attempt) ? fields.attempt : last?.attempt ?? 1;
      const check = allowed.has(fields.check) ? fields.check : undefined;
      const step = positive(fields.step) ? fields.step : undefined;
      state.lastSeen = new Date(time).toISOString();
      changed();
      if (phase === 'heartbeat' || (last?.phase === phase && last.attempt === attempt && last.check === check && last.step === step)) {
        return { type: 'heartbeat', sessionId, sequence: last.sequence, at: state.lastSeen };
      }
      const sequence = ++state.sequence;
      const event = eventFor(phase, sequence, attempt, check, step, state.lastSeen);
      state.events.push({ event, status: 'queued', attempts: 0 });
      while (state.events.length > capacity) {
        const evicted = state.events.shift();
        if (evicted.status === 'queued') state.dropped++;
      }
      return event;
    });
  }

  const replay = (after = 0) => update(s => s.events.filter(row => row.event.sequence > after)) ?? [];
  const stats = () => update(({ sequence, dropped, expired, lastSeen, events }) => ({
    sequence, dropped, expired, lastSeen, writeErrors, queued: events.filter(r => r.status === 'queued').length,
    ended: ends.has(events.at(-1)?.event.phase)
  })) ?? { writeErrors };

  // A transport explicitly returns 'accepted' or 'rejected'. No response,
  // exceptions and transient failures retry the same ID on a later flush.
  async function drain(send) {
    if (typeof send !== 'function') return stats();
    const through = stats().sequence;
    for (let i = 0; i < capacity; i++) {
      const row = update((s, time) => {
        const first = s.events.find(r => r.status === 'queued');
        if (first && first.event.sequence <= through && !(first.retryAt > time)) return first;
      });
      if (!row) break;
      const id = row.event.id;
      let result;
      try { result = await send(row.event); } catch { /* retry transient failures */ }
      const settled = update((s, time, changed) => {
        const r = s.events.find(v => v.event.id === id);
        if (!r || r.status !== 'queued') return true;
        changed();
        r.attempts++;
        if (result === 'accepted' || result === 'rejected') r.status = result;
        else if (r.attempts >= maxAttempts) {
          r.status = 'dropped';
          s.dropped++;
        } else {
          r.retryAt = time + Math.min(60_000, 1000 * 2 ** (r.attempts - 1));
          return false;
        }
        delete r.retryAt;
        return true;
      });
      if (!settled) break;
    }
    return stats();
  }
  return { sessionId, record, replay, stats, heartbeat: () => record('heartbeat'),
    flush: send => flushing ??= drain(send).finally(() => { flushing = undefined; }) };
}
