import { dayText } from './promise.mjs';
import { publicBuild, startTerms } from './project-list.mjs';
import { validRepo, validRef } from './target-command.mjs';
import { selectedTask } from './cards.mjs';
import { openLink, startNote } from './help.mjs';
import { taskLink } from './target-links.mjs';
import { providers, escapeHTML } from './swarm-model.mjs';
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
  ['Every piece of copy is checked against a rubric for its channel', 'Check announcements before publishing them']
]);
const presentation = {
  'serg1210/swarm#core': { category: 'Development', illustration: 'build' },
  'serg1210/swarm#gtm': { category: 'Writing', illustration: 'guide' },
  'serg1210/swarm-e2e-demo#demo': {
    category: 'Development',
    illustration: 'sample',
    fallback: 'Practice improving a text tool on GitHub'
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

export function projectList(model) {
  return model.projects.map((p) => {
    const group = model.groups.get(p.repo);
    const byRef = new Map(p.tasks.map((t) => [t.ref, t]));
    const ms = p.current;
    const done = p.tasks.length > 0 && p.merged === p.tasks.length;
    const target = ms || (done ? p.milestones.at(-1) : null);
    const next = selectedTask(p);
    const live = p.offline ? [] : group.live.filter((a) => (a.direct ? a.project === p.id : byRef.has(a.ref)));
    const people = new Set(live.map((a) => a.who?.toLowerCase()).filter(Boolean));
    const activity = live.map((a) => ({
      who: a.who,
      text: a.direct
        ? { coding: 'Writing a change', testing: 'Checking a change', reviewing: 'Reviewing a change' }[a.phase] ||
          'Working on this project'
        : byRef.get(a.ref)?.title || a.status || 'Working on this project',
      active: true,
      at: a.at
    }));
    for (const task of p.tasks) {
      const who = task.claim?.who;
      if (p.offline || task.state !== 'w' || !who) continue;
      people.add(who.toLowerCase());
      if (!live.some((a) => a.ref === task.ref)) activity.push({ who, text: task.title, active: true });
    }
    const authors = new Map(group.events.filter((a) => a.kind === 'submitted' && a.pr).map((a) => [a.pr, a.who]));
    for (const a of group.events) {
      const who = a.who || authors.get(a.pr) || a.receipt?.handle;
      if (!byRef.has(a.ref) || !who || !['merged', 'submitted', 'report'].includes(a.kind)) continue;
      activity.push({
        who,
        pr: a.pr,
        text: a.status || (a.kind === 'merged' ? 'Completed “' : 'Submitted “') + byRef.get(a.ref).title + '”',
        at: a.t
      });
    }
    const pct = target?.percent ?? Math.floor((100 * p.merged) / Math.max(1, p.tasks.length));
    const info = presentation[p.key];
    const goal = target?.benefit || p.vision || p.description || info?.fallback || 'See project details on GitHub';
    const release = publicBuild(target || {});
    const targetDate = target?.delivery?.targetAt || target?.promise?.promiseAt || target?.target;
    const candidates = [...(target?.tasks || p.tasks)].sort(
      (a, b) => Number(a.state === 'm') - Number(b.state === 'm')
    );
    const previewTask =
      p.available && !p.availabilityKnown
        ? candidates.find((t) => t.state === 'u' && byRef.get(t.ref)?.published === true && validRef(t.ref))
        : null;
    const benefits = [...new Set(candidates.map((t) => t.outcome || t.title).filter((t) => t && t !== goal))];
    return {
      id: p.key,
      repo: p.repo,
      name: (info && labels.get(p.name)) || p.name,
      registryName: p.name,
      release,
      targetDate: dayText(targetDate) ? targetDate : null,
      available: p.available,
      known: p.availabilityKnown,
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
      count: p.offline ? null : people.size,
      live: activity,
      complete: done,
      hours: (target || p).forecast?.likely || null,
      eligible: !!(next && validRef(next.ref) && p.available && p.availabilityKnown),
      open: (agent, ask) => openLink(next.ref, p.repo, agent, ask),
      ref: next?.ref,
      task: next?.title,
      url: '?board=1&focus=' + encodeURIComponent(p.key)
    };
  });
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
  const open = desktop && p?.eligible ? p.open(agent, ask) : null;
  const handoff = preview
    ? '<h2>' +
      e(preview.title) +
      '</h2>' +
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
      '<button class="' +
      (open ? 'surface' : 'primary') +
      '" data-copy="' +
      e(startNote(preview.ref, p.repo, agent, ask)) +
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
    handoff +
    (p && !preview
      ? '<p>That task is no longer available.</p><a href="' + e(p.url) + '">Browse project tasks</a>'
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
        (handoff ? 'surface' : 'primary') +
        '" data-copy="npx github:serg1210/swarm connect --runner ' +
        agent +
        '" data-feedback="Connection command copied">Copy command</button>') +
    '<a href="?board=1#help">Setup help</a></div></div>'
  );
}
