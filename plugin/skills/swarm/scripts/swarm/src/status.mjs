// One list of all work in progress: tasks, pull requests, queued task files, roadmap gaps and
// agent sessions. Pure: the caller reads and verifies GitHub, this only decides what each item is.
// The page, the CLI and the live audit share it so they never disagree. See docs/STATUS.md.

const FRESH_MS = 15 * 60000;
const DAY_MS = 24 * 3600000;
const SECTIONS = ['now', 'waiting', 'left', 'missing', 'shipped', 'done'];
// When several task rows share a key, the earliest state here wins.
const TASK_RANK = ['merged', 'parked', 'in-review', 'working', 'quiet', 'open'];

const SUBMISSION = /^\[swarm\] ([^/\s]+)\/([^:\s]+)(?::|$)/;
const TASK_FILE = /^\.swarm\/projects\/([^/]+)\/tasks\/([^/]+)\.md$/;
const CLOSES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi;

const time = (v) => (v == null ? NaN : Date.parse(v));
/** The latest valid time as ISO, or null. */
function latest(...values) {
  const t = Math.max(...values.map(time).filter(Number.isFinite));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function buildStatus({ now, claimTtlMinutes = 90, tasks = [], claims = [], pulls = [], issues = [], checkins = [] }) {
  const at = new Date(now).getTime();
  const age = (v) => at - time(v);
  const warnings = [];
  const openPulls = pulls.filter((p) => p.state === 'open' && !p.merged_at);

  // Latest check-in per session; a later row wins a tie.
  const sessions = new Map();
  for (const c of checkins) {
    const prev = sessions.get(c.session);
    if (!prev || time(c.at) >= time(prev.at)) sessions.set(c.session, c);
  }
  const isActive = (c) => c.phase !== 'stopped' && age(c.at) >= 0 && age(c.at) < FRESH_MS;

  // Swarm submissions and task-log issues, by task ref.
  const submissions = new Map();
  for (const p of openPulls) {
    const m = SUBMISSION.exec(p.title || '');
    if (m && !submissions.has(`${m[1]}/${m[2]}`)) submissions.set(`${m[1]}/${m[2]}`, p);
  }
  const logs = new Map();
  for (const i of issues) {
    const m = i.kind === 'task-log' && SUBMISSION.exec(i.title || '');
    if (m && !logs.has(`${m[1]}/${m[2]}`)) logs.set(`${m[1]}/${m[2]}`, i.number);
  }
  // The newest claim still inside its time to live, by task ref.
  const liveClaims = new Map();
  for (const c of claims) {
    if (!(age(c.at) < claimTtlMinutes * 60000)) continue;
    const prev = liveClaims.get(c.task);
    if (!prev || time(c.at) >= time(prev.at)) liveClaims.set(c.task, c);
  }

  const tasksByKey = new Map();
  for (const t of tasks) {
    const ref = `${t.project}/${t.id}`;
    const pr = submissions.get(ref);
    // Only a claimed task is in progress; a claim left on an open task is ignored.
    const claim = t.state === 'open' ? undefined : liveClaims.get(ref);
    const signal = claim && (claim.heartbeat ?? claim.at);
    let state, section;
    if (t.state === 'done') [state, section] = ['merged', age(t.mergedAt) < DAY_MS ? 'shipped' : 'done'];
    else if (t.state === 'parked') [state, section] = ['parked', 'waiting'];
    else if (pr) [state, section] = ['in-review', 'waiting'];
    else if (claim) [state, section] = [age(signal) < FRESH_MS ? 'working' : 'quiet', 'now'];
    else [state, section] = ['open', 'left'];
    const item = {
      kind: 'task', key: `task:${ref}`, title: t.title, state, section,
      updatedAt: latest(t.state === 'done' && t.mergedAt, claim?.at, signal, pr?.updated_at),
      links: { ...(logs.has(ref) && { issue: logs.get(ref) }), ...(pr && { pr: pr.number }) },
      project: t.project, milestone: t.milestone ?? null, plan: claim?.plan ?? null,
      ...(claim && { agent: claim.agent, worker: claim.worker, step: claim.step ?? null }),
    };
    const prev = tasksByKey.get(item.key);
    if (!prev || TASK_RANK.indexOf(state) < TASK_RANK.indexOf(prev.state)) tasksByKey.set(item.key, item);
  }
  const items = [...tasksByKey.values()];
  for (const item of items) {
    if (item.state !== 'quiet') continue;
    const minutes = Math.floor(age(item.updatedAt) / 60000);
    warnings.push({ code: 'silent', key: item.key, message: `${item.key.slice(5)} is claimed by ${item.agent} but has sent no signal for ${minutes} minutes` });
  }

  // Pull requests that are not Swarm submissions: open ones, and ones merged in the last day.
  for (const p of pulls) {
    if (SUBMISSION.test(p.title || '')) continue;
    let state, section;
    if (p.merged_at) {
      if (!(age(p.merged_at) < DAY_MS)) continue;
      [state, section] = ['merged', 'shipped'];
    } else if (p.state !== 'open') continue;
    else if (p.draft) [state, section] = ['working', 'now'];
    else if (p.checks === 'failure') [state, section] = ['checks-failing', 'waiting'];
    else if (p.review !== 'approved') [state, section] = ['needs-approval', 'waiting'];
    else if (p.checks === 'success') [state, section] = ['ready-to-merge', 'waiting'];
    else [state, section] = ['checks-pending', 'waiting'];
    // The newest active session on this pull request.
    const session = [...sessions.values()].filter((c) => c.pr === p.number && isActive(c))
      .reduce((a, c) => (a && time(a.at) >= time(c.at) ? a : c), undefined);
    items.push({
      kind: 'change', key: `pr:${p.number}`, title: p.title, state, section,
      updatedAt: latest(p.merged_at || p.updated_at), links: { pr: p.number },
      plan: session?.note ?? null, ...(session && { agent: session.agent }),
    });
  }

  // Task files added in open pull requests, for tasks not yet on main.
  const queued = new Map();
  for (const p of openPulls) {
    for (const path of p.addedTaskFiles || []) {
      const m = TASK_FILE.exec(path);
      const ref = m && `${m[1]}/${m[2]}`;
      if (!m || tasksByKey.has(`task:${ref}`) || queued.has(ref)) continue;
      queued.set(ref, { kind: 'queued-task', key: `queued:${ref}`, title: ref, state: 'queued', section: 'left',
        updatedAt: latest(p.updated_at), links: { pr: p.number }, project: m[1] });
    }
  }
  items.push(...queued.values());

  // Roadmap issues that no task and no open pull request covers.
  const covered = new Set(tasks.map((t) => t.sourceIssue).filter((n) => n != null).map(Number));
  for (const p of openPulls) for (const m of String(p.body || '').matchAll(CLOSES)) covered.add(Number(m[1]));
  for (const i of issues) {
    if (i.kind !== 'other' || i.state === 'closed' || covered.has(i.number)) continue;
    items.push({ kind: 'gap', key: `issue:${i.number}`, title: i.title, state: 'missing', section: 'missing',
      updatedAt: latest(i.updated_at), links: { issue: i.number } });
  }

  for (const c of sessions.values()) {
    const active = isActive(c);
    items.push({
      kind: 'session', key: `session:${c.session}`, title: `${c.agent} ${c.phase}`,
      state: active ? 'active' : 'stopped', section: active ? 'now' : 'done',
      updatedAt: latest(c.at), links: { ...(c.pr != null && { pr: c.pr }) },
      agent: c.agent, project: c.project, plan: c.note ?? null, step: c.phase,
    });
  }

  // By section, then newest first with no time last, then by key so the order is stable.
  const t = (i) => (i.updatedAt ? time(i.updatedAt) : -Infinity);
  items.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || t(b) - t(a) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const count = (f) => items.filter(f).length;
  return {
    items,
    summary: {
      openPulls: openPulls.length,
      openTasks: count((i) => i.kind === 'task' && i.state === 'open'),
      queued: queued.size,
      inProgress: count((i) => i.section === 'now'),
      waiting: count((i) => i.section === 'waiting'),
      missing: count((i) => i.section === 'missing'),
      shipped24h: count((i) => i.section === 'shipped'),
      generatedAt: new Date(at).toISOString(),
    },
    warnings,
  };
}
