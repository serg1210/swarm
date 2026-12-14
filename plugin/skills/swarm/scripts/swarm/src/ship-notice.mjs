// A notice is local to the worker. No invite is sent and no public identity is inferred.
import path from 'node:path';
import { marginText } from '../site/promise.mjs';
import { SITE } from './offers.mjs';
import { safeBuildUrl } from './release.mjs';
import { SWARM_HOME, readJson, sha256, writeJson } from './util.mjs';

const title = value => String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f\s]+/g, ' ').trim();
const newest = (a, b) => Date.parse(b.shippedAt) - Date.parse(a.shippedAt);

function noticeRows({ me, milestones, receipts, since = null, site = SITE }) {
  if (!me) return [];
  const mine = new Map();
  for (const r of receipts) {
    if (r.signer?.id !== me || r.valid === false || (r.kind && r.kind !== 'receipt')) continue;
    const runner = typeof r.agent?.runner === 'string' ? r.agent.runner.split(':').at(-1).toLowerCase() : null;
    const key = `${r.project}/${r.task}`;
    const at = r.ts === undefined ? -Infinity : Date.parse(r.ts);
    if (at < (mine.get(key)?.at ?? Infinity)) mine.set(key, { runner, at });
  }
  const notices = [];
  const cutoff = since == null ? -Infinity : Date.parse(since);
  for (const m of milestones) {
    const shipped = Date.parse(m.shippedAt);
    if (!m.complete || !(shipped > cutoff)) continue;
    const tasks = m.tasks.filter(t => mine.get(t.ref)?.at <= shipped);
    if (!tasks.length) continue;
    const version = title(m.title);
    const subject = tasks.length === 1 ? `task ${title(tasks[0].title)}` : `${tasks.length} tasks`;
    const margin = marginText((Date.parse(m.promiseAt) - shipped) / 3_600_000);
    const url = m.delivery?.state === 'available' && safeBuildUrl(m.delivery.url);
    const link = url ? ` Try it: ${url}` : '';
    const text = `Your ${subject} shipped in ${version}${margin ? ', ' + margin : ''}.${link}`;
    const runners = new Set(tasks.map(t => mine.get(t.ref).runner).filter(Boolean));
    const quota = !runners.size || (runners.size === 1 && runners.has('claude')) ? 'Claude quota'
      : runners.size === 1 && runners.has('codex') ? 'Codex quota' : 'agent quota';
    const share = `I helped ship ${version} with my leftover ${quota}.${link} Join me: ${site}`;
    notices.push({ shippedAt: m.shippedAt, version, text, share });
  }
  return notices.sort(newest);
}

export function shipNotices(options) {
  return noticeRows(options).map(({ version, text, share }) => ({ version, text, share }));
}

/** A preview reads the last delivery seen by this worker in each project. Only real runs advance it. */
export function deliveredNotices({ me, repo, projects, receipts, mark = false, home = SWARM_HOME, now = new Date() }) {
  if (!me) return [];
  const rows = [];
  const first = new Map();
  for (const r of receipts) {
    if (!r.valid || r.kind !== 'receipt' || !(Date.parse(r.ts) <= +now)) continue;
    const key = `${r.project}/${r.task}`;
    if (!first.has(key) || Date.parse(r.ts) < Date.parse(first.get(key).ts)) first.set(key, r);
  }
  const valid = [...first.values()].filter(r => r.signer?.id === me);
  if (!valid.length) return [];
  for (const p of projects) {
    const milestones = p.milestones.filter(m => m.delivery?.state === 'available' && Date.parse(m.delivery.verifiedAt) <= +now)
      .map(m => ({ ...m, shippedAt: m.delivery.verifiedAt, promiseAt: m.delivery.targetAt || m.promise?.promiseAt }));
    if (!milestones.length) continue;
    const file = path.join(home, 'ship-notices', sha256(JSON.stringify([me, repo, p.id])) + '.json');
    let since = null;
    try { since = readJson(file, null)?.since ?? null; } catch { /* Repeat a notice if local state was damaged. */ }
    const notices = noticeRows({ me, milestones, receipts: valid, since: Number.isFinite(Date.parse(since)) ? since : null });
    rows.push(...notices);
    if (mark === true && notices.length) {
      try { writeJson(file, { since: notices[0].shippedAt }); } catch { /* A read-only home cannot block a run. */ }
    }
  }
  return rows.sort(newest);
}
