// Offline evidence for one controlled run. No browser analytics, disk or network.
// Only the test harness supplies synchronized emission and observation clocks.
function requireValue(condition, message) {
  if (!condition) throw new TypeError(message);
}

function timestamp(value) {
  const ms = typeof value === 'string' ? Date.parse(value) : value;
  requireValue(Number.isSafeInteger(ms) && ms >= 0 &&
    (typeof value !== 'string' || new Date(ms).toISOString() === value), 'Invalid observation time');
  return ms;
}

function label(value) {
  requireValue(typeof value === 'string' && value.trim().length > 0, 'Missing measurement key');
  return value;
}

// Retain the first observation. A reconnect or a later render cannot erase it.
function earliest(rows, key, field) {
  const times = new Map();
  for (const row of rows) {
    const id = key(row);
    times.set(id, Math.min(times.get(id) ?? Infinity, timestamp(row[field])));
  }
  return times;
}

const pair = ({ id, client }) => JSON.stringify([label(id), label(client)]);
const counts = () => ({ eligible: 0, accepted: 0, received: 0, rendered: 0, onTime: 0 });
function summary(total, synchronized) {
  const rate = synchronized && total.eligible ? total.onTime / total.eligible : null;
  return { ...total, rate, passed: rate === null ? null : rate >= 0.95 };
}

/**
 * One observation per transition and client eligible at emission. The emitter
 * supplies the frozen client list, including clients that later disconnected.
 * The renderer records only visible entries identifying this exact event ID.
 */
export function auditDelivery({ synchronized, emissions, accepted = [], receipts = [], renders = [] }) {
  const stored = earliest(accepted, row => label(row.id), 'acceptedAt');
  const read = earliest(receipts, pair, 'at');
  const shown = earliest(renders.filter(row => row.visible === true), pair, 'at');
  const seen = new Set(), groups = new Map(), total = counts();
  const misses = [];
  const timed = synchronized === true;
  for (const event of emissions) {
    if (event.type === 'heartbeat') continue;
    const id = label(event.id);
    if (seen.has(id)) continue; // the original emission, never a retry, defines eligibility
    seen.add(id);
    requireValue(['start', 'transition', 'end'].includes(event.type), 'Invalid event type');
    const host = label(event.host), provider = label(event.provider);
    const key = JSON.stringify([host, provider]);
    if (!groups.has(key)) groups.set(key, { host, provider, ...counts() });
    const clients = new Set();
    const start = timestamp(event.at);
    for (const client of event.clients) {
      const name = label(client.id);
      requireValue(!clients.has(name), 'Duplicate client');
      clients.add(name);
      requireValue(typeof client.visible === 'boolean' && typeof client.connected === 'boolean', 'Unknown eligibility');
      if (!client.visible || !client.connected) continue;
      const observation = pair({ id, client: name });
      const a = stored.get(id), b = read.get(observation), c = shown.get(observation);
      const problem = a === undefined ? 'acceptance' : b === undefined ? 'receipt' : c === undefined ? 'render'
        : !timed ? 'unsynchronized' : a < start || b < a || c < b ? 'clock' : c - start > 5000 ? 'late' : null;
      if (problem) misses.push({ id, client: name, problem });
      for (const entry of [total, groups.get(key)]) {
        entry.eligible++;
        if (a !== undefined) entry.accepted++;
        if (b !== undefined) entry.received++;
        if (c !== undefined) entry.rendered++;
        if (!problem) entry.onTime++;
      }
    }
  }
  return { ...summary(total, timed), groups: [...groups.values()].map(g => summary(g, timed)), misses };
}

// Compare visible history, including duplicates and order, separately from speed.
export function auditRecovery({ synchronized, expected, recovered, reconnectedAt, caughtUpAt, expired = false }) {
  expected.forEach(label);
  recovered.forEach(label);
  requireValue(new Set(expected).size === expected.length, 'Duplicate source event');
  const exact = expected.length === recovered.length && expected.every((id, i) => id === recovered[i]);
  const elapsed = synchronized === true && caughtUpAt != null ? timestamp(caughtUpAt) - timestamp(reconnectedAt) : null;
  const measured = expected.length > 0 && synchronized === true;
  const passed = measured ? !expired && exact && elapsed !== null && elapsed >= 0 : null;
  return { expected: expected.length, recovered: recovered.length, expired, passed, catchUpMs: passed ? elapsed : null };
}

// Aggregate counts only, with a 95% Wilson interval for each binomial share.
function proportion({ yes, total }) {
  requireValue(Number.isSafeInteger(yes) && Number.isSafeInteger(total) && yes >= 0 && yes <= total, 'Invalid cohort count');
  if (!total) return { yes, total, rate: null, interval: null };
  const rate = yes / total, z = 1.96;
  const center = yes + z * z / 2;
  const half = z * Math.sqrt(yes * (1 - rate) + z * z / 4);
  const bound = n => Math.max(0, Math.min(1, n / (total + z * z)));
  return { yes, total, rate, interval: [bound(center - half), bound(center + half)] };
}

const outcomes = ['understood5s', 'firstTask', 'firstPR7d', 'returnedDay7', 'falseActivity', 'unintendedStarts'];

// Independent of synthetic delivery tests. Never export visitor rows or authorize expansion.
export function compareParticipation({ github, pilot }) {
  function summarize(arm) {
    if (!arm || arm.source !== 'consented-visitors' || arm.windowClosed !== true) return null;
    return Object.fromEntries(outcomes.map(key => [key, proportion(arm[key])]));
  }
  const baseline = summarize(github), trial = summarize(pilot);
  const differences = Object.fromEntries(outcomes.map(key => {
    const a = baseline?.[key].rate, b = trial?.[key].rate;
    return [key, a == null || b == null ? null : b - a];
  }));
  return { github: baseline, pilot: trial, differences, decision: 'review required' };
}
