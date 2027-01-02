import { publicRole } from './live.mjs';
import { recentActivity } from './target-activity.mjs';
import { dayText } from './promise.mjs';
import { publicBuild, startTerms } from './project-list.mjs';
import { validRepo, validRef } from './target-command.mjs';
import { selectedTask } from './cards.mjs';
import { openLink, startNote } from './help.mjs';
import { taskLink } from './target-links.mjs';
import { providers, escapeHTML, savedProjects } from './swarm-model.mjs';
import { icon } from './swarm-icons.mjs';

const e = escapeHTML;
// Artwork and categories are presentation choices. The registry owns names, goals and milestones.
const labels = new Map([
  ['Swarm GTM harness', 'Swarm launch guide'],
  ['swarm-e2e-demo', 'Swarm practice project'],
  [
    'A maintainer with only a vision gets set up, and the project keeps drafting tasks that move toward that vision',
    'Turn a project idea into tasks your AI can start'
  ],
  [
    'You see what a merged task costs and how far the vision is, and no attempt is lost to a clash or a brief outage',
    'See what each task costs and pick up where your AI left off'
  ],
  ['Every piece of copy is checked against a rubric for its channel', 'Help a first-time visitor become a contributor']
]);
const presentation = {
  'serg1210/swarm#core': { category: 'Development', illustration: 'build' },
  'serg1210/swarm#gtm': { category: 'Writing', illustration: 'guide' },
  'serg1210/swarm-e2e-demo#demo': {
    category: 'Development',
    illustration: 'sample',
    fallback: 'Make your first pull request by fixing a small text tool'
  }
};

export const liveKey = 'swarm.projects.v1.board';
export function saveLaunch(store, run, project) {
  // Device links are short-lived secrets and stay in sessionStorage in join-project.
  const { repo, ref, runner, login, sentAt } = run;
  if (!validRepo(repo) || !validRef(ref) || !Object.hasOwn(providers, runner)) return;
  const record = {
    repo,
    ref,
    runner,
    login,
    sentAt,
    agent: runner,
    status: 'Waiting for GitHub to confirm.',
    title: project.tasks.find((t) => t.ref === ref)?.title || ref
  };
  try {
    const state = JSON.parse(store.getItem(liveKey)) || {};
    state.runs = { ...state.runs, [project.key]: record };
    store.setItem(liveKey, JSON.stringify(state));
  } catch {
    /* The initiating tab can still track the run. */
  }
  return record;
}

// Remember a project the visitor brought in, or refresh one already remembered. Opening someone's link saves nothing.
export function saveBrought(store, { repo, id, state }, own) {
  try {
    const saved = JSON.parse(store.getItem(liveKey)) || {};
    const known = savedProjects(saved.brought);
    if (!own && !known.some((x) => x.repo === repo)) return;
    const [entry] = savedProjects([{ repo, id, state }]);
    if (!entry) return;
    saved.brought = [entry, ...known.filter((x) => x.repo !== repo)].slice(0, 12);
    store.setItem(liveKey, JSON.stringify(saved));
    return true;
  } catch {
    /* Private browsing can refuse storage. The page itself still works. */
  }
}

// The AI picked on the board is the one the other pages use next.
export function saveAgent(store, agent) {
  try {
    store.setItem(liveKey, JSON.stringify({ ...JSON.parse(store.getItem(liveKey)), agent }));
  } catch {
    /* Private browsing can refuse storage. The choice lasts for this page. */
  }
}

// A task taken from the board on a phone joins the project, exactly as it does on the front page.
export function saveJoin(store, id, { ref, title, agent }, handed = false) {
  try {
    const saved = JSON.parse(store.getItem(liveKey)) || {};
    saved.followed = [...new Set([...(Array.isArray(saved.followed) ? saved.followed : []), id])];
    saved.sent = { ...saved.sent, [id]: { ref, title, agent, ...(handed ? {} : { handed: false }), at: new Date().toISOString() } };
    saved.agent = agent;
    store.setItem(liveKey, JSON.stringify(saved));
  } catch {
    /* Private browsing can refuse storage. The setup page still opens. */
  }
}

export function describeRun(run, result) {
  const finished = ['merged', 'verified', 'stopped', 'closed'].includes(result.state);
  return {
    ...run,
    status: result.text,
    finished,
    retryable: result.retryable === true,
    pr: result.pr,
    phase: result.state
  };
}

const directText = { coding: 'Writing a change', testing: 'Checking a change', reviewing: 'Reviewing a change' };
const agentNames = [...Object.values(providers), 'Hermes', 'Claude Code', 'Claude Cowork'];

const sameRepo = (repo, expected) => typeof repo === 'string' && repo.toLowerCase() === expected.toLowerCase();
const terminal = new Set(['submitted', 'released', 'held', 'merged', 'closed', 'stopped']);
const ended = row => row.pr || terminal.has(row.phase) || terminal.has(row.kind);

function activeSessions(project, byRef, rows) {
  const latest = new Map();
  for (const row of rows) {
    if (!row || (row.repo !== undefined && !sameRepo(row.repo, project.repo))) continue;
    if ((row.direct || row.project !== undefined) && row.project !== project.id) continue;
    if (row.direct ? !(row.key || row.ref) : !byRef.has(row.ref)) continue;
    const key = row.direct
      ? JSON.stringify(['direct', String(row.key || row.ref)])
      : JSON.stringify([row.ref, row.claimId, row.claimId == null ? row.key || row.who?.toLowerCase() : null]);
    const previous = latest.get(key);
    const time = Date.parse(row.at) || 0;
    const prior = Date.parse(previous?.at) || 0;
    if (!previous || time > prior || (time === prior && ended(row))) {
      latest.set(key, row);
    }
  }
  // A closing update supersedes earlier work even when samples arrive out of order.
  return [...latest.values()].filter(row =>
    !ended(row) && !row.reserved && row.phase !== 'claimed' && (!row.kind || row.kind === 'progress')
  );
}

function evidenceUrl(url, repo) {
  const match = typeof url === 'string' && /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/[1-9]\d*#issuecomment-[1-9]\d*$/.exec(url);
  return match && sameRepo(match[1], repo) ? url : null;
}

export function projectList(model, now = model.now ?? Date.now()) {
  return model.projects.map((p) => {
    const group = model.groups.get(p.repo) ?? [...model.groups].find(([repo]) => sameRepo(repo, p.repo))?.[1];
    const offline = p.offline || !Array.isArray(group?.live);
    const hasHistory = Array.isArray(group?.events);
    const events = (hasHistory ? group.events : []).filter(a => a && !a.unscoped && (a.repo === undefined || sameRepo(a.repo, p.repo)) &&
      (a.project === undefined || a.project === p.id) &&
      typeof a.ref === 'string' && a.ref.startsWith(p.id + '/'))
      .map(a => a.repo ? a : { ...a, repo: p.repo });
    const recent = recentActivity({ repo: p.repo, project: p.id }, events, now);
    const byRef = new Map(p.tasks.map((t) => [t.ref, t]));
    const ms = p.current;
    const done = p.tasks.length > 0 && p.merged === p.tasks.length;
    const target = ms || (done ? p.milestones.at(-1) : null);
    const next = selectedTask(p);
    const live = offline ? [] : activeSessions(p, byRef, group.live);
    const people = new Set(live.map((a) => a.who?.toLowerCase()).filter(Boolean));
    const activity = live.map((a) => {
      const { who, ref, at, step, total, status, key, claimId } = a;
      const phase = a.phase || 'coding';
      const text = a.direct
        ? Object.hasOwn(directText, phase) && directText[phase]
        : [byRef.get(ref)?.title, status].filter(Boolean).join(' · ');
      // Older direct check-ins carry the provider only in their formatted status.
      const provider = a.agent ?? (a.direct && status?.split(' · ')[0]);
      const agent = agentNames.find((name) => name === provider || name.toLowerCase() === provider) || 'Agent';
      return {
        who, ref, at, phase, step, total, agent, status, key, claimId,
        ...(publicRole(a.role) && { role: a.role }),
        url: evidenceUrl(a.url, p.repo),
        text: text || 'Working on this project',
        active: true
      };
    });
    // Only disambiguate matching public labels. Never display a worker key or local session ID.
    const labels = new Map();
    for (const row of activity) {
      const label = JSON.stringify([row.who?.toLowerCase(), row.role, row.agent]);
      if (!labels.has(label)) labels.set(label, []);
      labels.get(label).push(row);
    }
    for (const rows of labels.values()) {
      if (rows.length < 2) continue;
      for (const row of rows) {
        if (validRef(row.ref)) row.suffix = row.ref + (Number.isSafeInteger(row.claimId) ? ' #' + row.claimId : '');
      }
    }
    const opened = new Set(events.filter((a) => a.kind === 'submitted' && a.pr).map((a) => a.pr));
    const handled = new Set(events.filter((a) => ['submitted', 'merged'].includes(a.kind)).map((a) => a.ref));
    const authors = new Map(events.filter((a) => a.kind === 'submitted' && a.pr).map((a) => [a.pr, a.who]));
    const seen = new Set();
    for (const a of events) {
      const who = a.who || a.by || authors.get(a.pr) || a.receipt?.handle;
      if (!byRef.has(a.ref) || !who || !['merged', 'submitted', 'report', 'claimed', 'reviewed'].includes(a.kind)) continue;
      // A claim is news until its change arrives. After that the change says it better.
      if (a.kind === 'claimed' && (handled.has(a.ref) || byRef.get(a.ref).state === 'w')) continue;
      // The pull request itself is already listed, so its worker's closing note says nothing new.
      if (a.kind === 'report' && opened.has(Number(/#(\d+)/.exec(a.status)?.[1]))) continue;
      if (a.pr && ['submitted', 'merged'].includes(a.kind)) {
        const key = a.kind + '/' + a.pr;
        if (seen.has(key)) continue;
        seen.add(key);
      }
      activity.push({
        who,
        kind: a.kind,
        pr: a.pr,
        text: a.status || ({ merged: 'Completed “', claimed: 'Reserved “', reviewed: a.verdict === 'approve' ? 'Approved “' : 'Reviewed “' }[a.kind] || 'Submitted “') + byRef.get(a.ref).title + '”',
        at: a.t
      });
    }
    const pct = target?.percent ?? Math.floor((100 * p.merged) / Math.max(1, p.tasks.length));
    const info = presentation[p.key];
    const goal = target?.benefit || p.vision || p.description || info?.fallback || 'See project details on GitHub';
    const release = publicBuild(target || {}, now);
    const targetDate = target?.delivery?.targetAt || target?.promise?.promiseAt || target?.target;
    const candidates = [...(target?.tasks || p.tasks)].sort(
      (a, b) => Number(a.state === 'm') - Number(b.state === 'm')
    );
    const previewTask =
      p.available && !p.availabilityKnown
        ? [...candidates, ...p.tasks].find((t) => t.state === 'u' && !handled.has(t.ref) && byRef.get(t.ref)?.published === true && validRef(t.ref))
        : null;
    const prsFresh = hasHistory && !p.reviewsUnknown && (group.prsFresh === undefined ? !offline : group.prsFresh === true);
    const known = !offline && prsFresh && p.availabilityKnown;
    const eligible = !!(next && validRef(next.ref) && p.available && known);
    // A published task can be checked in the app even when the browser has no live feed.
    // Only a confirmed open task may go directly to a paired runner.
    const task = eligible ? next : previewTask;
    const benefits = [...new Set(candidates.map((t) => t.outcome || t.title).filter((t) => t && t !== goal))];
    return {
      id: p.key,
      repo: p.repo,
      name: (info && labels.get(p.name)) || p.name,
      registryName: p.name,
      release,
      targetDate: dayText(targetDate) ? targetDate : null,
      available: p.available,
      known,
      repositoryUrl: 'https://github.com/' + p.repo,
      previewTask,
      terms: startTerms,
      illustration: info?.illustration,
      category: info?.category || 'Community',
      v: target?.id || '',
      milestone: target?.title,
      goal: (info && labels.get(goal)) || goal,
      benefits,
      pct,
      count: offline ? null : people.size,
      sessionCount: offline ? null : live.length,
      recent,
      asOf: new Date(now).toISOString().slice(0, 10),
      syncedAt: group?.syncedAt || p.syncedAt || null,
      prsFresh,
      live: activity,
      complete: done,
      openTasks: known && p.available ? p.tasks.filter((t) => t.state === 'o').length : null,
      hours: (target || p).forecast?.likely || null,
      eligible,
      open: (agent, ask) => task && openLink(task.ref, p.repo, agent, !eligible || ask),
      prompt: (agent, ask) => task && startNote(task.ref, p.repo, agent, !eligible || ask),
      ref: next?.ref,
      task: next?.title,
      outcome: next?.outcome,
      taskVersion: p.milestones?.find((ms) => ms.tasks?.some((t) => t.ref === next?.ref))?.id,
      taskState: (ref) => {
        const t = byRef.get(ref);
        return t && { state: t.state, who: t.pr?.who || t.claim?.who, pr: t.pr?.n };
      },
      url: '?board=1&focus=' + encodeURIComponent(p.key)
    };
  });
}

/** Totals and people for the live strip and the Activity page. Null means GitHub has not confirmed it. */
export function networkFacts(model, data, list = model.projects && projectList(model)) {
  const own = model.groups.get('serg1210/swarm');
  // A missing community feed must not erase sessions from healthy projects.
  // Keep the exact total unknown so it cannot drive availability decisions.
  const observed = list?.filter(p => p.sessionCount != null);
  const count = observed?.reduce((n, p) => n + p.sessionCount, 0);
  const known = list
    ? list.length && observed.length === list.length
    : [...model.groups.values()].some(g => g.projects.some(p => !p.offline));
  return {
    active: known ? (count ?? model.active) : null,
    ...(!known && observed?.length ? { observedActive: count } : {}),
    review: own?.projects?.some((p) => !p.reviewsUnknown) ? own.repoPulls?.length ?? null : null,
    merged: Number.isSafeInteger(model.overall?.total) ? model.overall.total : null,
    people: (data.fame || []).slice(0, 5).map((x) => ({ who: String(x.handle), tasks: x.tasks, lines: x.linesChanged }))
  };
}

export function connectionPage(p, agent, ready, desktop, run, unsure) {
  const options = Object.entries(providers)
    .map(
      ([k, n]) =>
        '<button data-agent="' +
        k +
        '" aria-pressed="' +
        (agent === k) +
        '">' +
        icon(k === 'codex' ? 'openai' : k, 21) +
        n +
        '</button>'
    )
    .join('');
  const preview = p?.eligible ? { ref: p.ref, title: p.task } : p?.previewTask;
  // An earlier start may still be running, so another attempt needs its own approval.
  const earlier = run && !run.finished;
  const ask = !p?.eligible || !!earlier || !!unsure;
  const open = desktop && preview ? p.open(agent, ask) : null;
  // Agents need a computer. A phone carries the project and the chosen AI there.
  const away = !desktop && !ready && !!p;
  const send = away
    ? '<p>Your AI runs on a computer. Send yourself this page and start there.</p><button class="primary" data-id="' +
      e(p.id) +
      '" data-send="' +
      e(new URL('?' + new URLSearchParams({ view: 'setup', id: p.id, agent }), globalThis.location?.href || 'https://serg1210.github.io/swarm/').href) +
      '">Send link to my computer</button>'
    : '';
  const handoff = preview
    ? '<h2><small>Your task' + (p.eligible && p.taskVersion && p.taskVersion !== p.v ? ', part of version ' + e(p.taskVersion) : '') + '</small>' +
      e(preview.title) +
      '</h2>' +
      (p.eligible && p.outcome ? '<p>' + e(p.outcome) + '</p>' : '') +
      (p.eligible ? '' : '<p>Availability is unknown. Ask your AI to check before starting.</p>') +
      (earlier ? '<p>You already started “' + e(run.title || run.ref) + '”. ' + e(run.status) + '</p>' : '') +
      (open
        ? '<p>' +
          providers[agent] +
          ' opens with the request filled in. ' +
          (ask ? 'It asks you before starting.' : 'Send it to start.') +
          '</p><a class="primary" data-open href="' +
          e(open) +
          '">Open in ' +
          providers[agent] +
          '</a><p>Nothing opened? Copy the request and paste it into ' +
          providers[agent] +
          '.</p>'
        : '') +
      '<p class="needs"><b>First time?</b> Your computer needs ' +
      providers[agent] +
      ', <a href="https://nodejs.org">Node 20 or newer</a>, <a href="https://git-scm.com">Git</a> and the <a href="https://cli.github.com">GitHub CLI</a>, signed in with <code>gh auth login</code>. If something is missing, ' +
      providers[agent] +
      ' stops and tells you what to do.</p>' +
      '<button class="' +
      (open || away ? 'surface' : 'primary') +
      '" data-copy="' +
      e(p.prompt(agent, ask)) +
      '" data-feedback="Request copied. Paste it into ' +
      providers[agent] +
      '.">Copy request for ' +
      providers[agent] +
      '</button><a href="' +
      e(taskLink(p.repo, preview.ref) + '&runner=' + agent) +
      '">Open task details</a>'
    : '';
  return (
    '<h1>' +
    (p ? e(p.name) : 'Connect your AI') +
    '</h1><div class="duo"><div><div class="tools">' +
    options +
    '</div>' +
    send +
    handoff +
    (p && !preview
      ? '<p>' +
        (p.known ? 'That task is no longer available.' : 'GitHub has not confirmed which tasks are open. Try again in a few minutes.') +
        '</p><a href="' + e(p.url) + '">Browse project tasks</a>'
      : '') +
    '<p>' +
    (agent === 'opencode'
      ? 'OpenCode bills your provider for one task, up to your per-attempt budget (default $3.00). It'
      : 'One task uses your AI credits and') +
    ' may publish a change under your GitHub name. Your computer must stay on. Stop it in the app or terminal where it runs.</p></div><div><h2>' +
    (ready ? 'Computer connected' : 'Start tasks without opening an app') +
    '</h2>' +
    (ready
      ? ''
      : '<p>Run this command on your computer. Open the link it gives you.</p><code>npx github:serg1210/swarm connect --runner ' +
        agent +
        '</code><button class="' +
        (handoff || away ? 'surface' : 'primary') +
        '" data-copy="npx github:serg1210/swarm connect --runner ' +
        agent +
        '" data-feedback="Connection command copied">Copy command</button>') +
    '<a href="?board=1#start">Setup help</a></div></div>'
  );
}
