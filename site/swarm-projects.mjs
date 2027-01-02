import { icon } from './swarm-icons.mjs';
import {
  samples,
  xInvite,
  shareAddress,
  shareCards,
  draft,
  unpack,
  escapeHTML,
  providers,
  repository,
  savedProjects,
  filterProjects,
  forecastScenario,
  acceleration,
  elapsed
} from './swarm-model.mjs';
import { preview, play } from './swarm-preview.mjs';
const e = escapeHTML;
const local = globalThis.location?.protocol === 'file:';
const params = () => new URLSearchParams(local ? location.hash.slice(1) : location.search);
const addressFor = (q) => (local ? '#' : '?') + q;
const finished = (r) => !!r?.finished;
const steps = ['Preparing change', 'Checking change', 'Ready for review'];
const stage = (r) => (finished(r) ? 3 : Math.min(2, Math.floor(elapsed(r) / 6000)));
const assignment = (p) => p.work[0];
const featureNames = ['Eight-player racing', 'Shared villages', 'Drum recording', 'Offline maps'];
const sharedGoal = (p) => featureNames[p.art] || p.goal;
const waiting = (r) => finished(r) && creditCost(r) > 1 && !r.released;
const fmt = (n) => n.toLocaleString('en-US');
const providerIcon = (k) => icon(k === 'codex' ? 'openai' : k, 21);
const button = (label, act, cl = 'surface', id = '') =>
  `<button class="${cl}" data-act="${act}" data-id="${e(id)}">${label}</button>`;
const meter = (p, n = 40) =>
  `<span class="meter" aria-label="${p.pct}% complete" role="img">${Array.from({ length: n }, (_, i) => '<i class="' + (i < Math.round((p.pct * n) / 100) ? 'filled' : '') + '"></i>').join('')}</span>`;
const version = (p) => (/^\d/.test(p.v) ? 'Version ' + p.v : p.milestone || 'Project details');
const cover = (p) =>
  p.illustration
    ? `<span class="cover diagram ${e(p.illustration)}"></span>`
    : Number.isInteger(p.art)
      ? `<span class="cover art${p.art}" role="img" aria-label="${e(p.name)} preview"></span>`
      : `<span class="cover monogram">${e(p.name.slice(0, 2))}</span>`;
const tag = (key, id, on) => `data-${key}="${e(id)}" aria-pressed="${on}"`;
const nav = (view, label, params = {}, cl = 'plain') =>
  `<button class="${cl}" data-go="${e(view)}" data-params="${e(JSON.stringify(params))}">${label}</button>`;
function ppl(p) {
  if (p.count == null) {
    const sync = new Date(p.syncedAt);
    return 'Activity unavailable' + (p.syncedAt && Number.isFinite(+sync) ? ' · Last sync ' + sync.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '');
  }
  if (p.sim) return fmt(p.count) + ' working';
  // A single GitHub contributor can have several live sessions. Older project
  // models expose the active rows without a separate session total.
  const sessions = p.sessionCount ?? (p.live || []).filter(row => row.active).length;
  if (sessions || p.sessionCount === 0) {
    return fmt(sessions) + (sessions === 1 ? ' session' : ' sessions') +
      ' · ' + fmt(p.count) + (p.count === 1 ? ' contributor' : ' contributors');
  }
  if (p.openTasks) return fmt(p.openTasks) + (p.openTasks === 1 ? ' task open' : ' tasks open');
  if (p.complete) return 'All tasks done';
  return p.openTasks == null && p.available ? 'Tasks not confirmed' : 'No tasks open';
}
const ago = (at) => {
  const s = Math.max(0, (Date.now() - Date.parse(at)) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
};
const stamp = (at, signal) => (Number.isFinite(Date.parse(at)) ? `<time${signal ? ' class="nowtag" data-signal="' + e(signal) + '"' : ''} datetime="${e(at)}" title="${e(new Date(at).toLocaleString())}">${ago(at)}</time>` : '');
function summary(p) {
  if (!p.recent) return '';
  const { opened, merged, latestMerge } = p.recent;
  const totals = [
    (p.prsFresh || opened) && opened + ' opened',
    (p.prsFresh || merged) && merged + ' merged',
    !p.prsFresh && 'PR updates unavailable'
  ].filter(Boolean).join(' · ');
  const link = latestMerge ? ` · <a href="${e(p.repositoryUrl)}/pull/${latestMerge.pr}">Latest merge #${latestMerge.pr}</a>` : '';
  return `<p class="observed">Observed in 24 hours · ${e(p.asOf)} UTC · ${totals}${link}</p>`;
}
function identity(a, compact = false) {
  const who = a.who || '';
  const login = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(who)
    ? `<a class="inline" href="https://github.com/${who}">@${who}</a>` : e(who || 'Contributor');
  const provider = e(a.agent || 'Agent');
  const suffix = a.suffix ? ' · ' + e(a.suffix) : '';
  if (compact && a.role) return login + '’s ' + e(a.role) + suffix + '<br><small>' + provider + '</small>';
  return [login, a.role && e(a.role), provider].filter(Boolean).join(' · ') + suffix;
}
function progress(a, phaseOnly = false) {
  if (!a.active || a.p.sim) return e(a.text);
  const valid = Number.isSafeInteger(a.step) && Number.isSafeInteger(a.total) && a.step > 0 && a.step <= a.total && a.total < 1000;
  return e([!phaseOnly && a.text, !phaseOnly && a.agent, a.phase, valid && 'Step ' + a.step + ' of ' + a.total].filter(Boolean).join(' · '));
}
const signalId = (p, a) => JSON.stringify([p.id, a.ref, a.claimId, a.key, a.who]);
const face = (who, on) => `<i class="face${on ? ' on' : ''}" aria-hidden="true">${e(String(who || '?').replace(/^Your /, '').slice(0, 1).toUpperCase())}</i>`;
function time(p) {
  if (!p.hours) return p.complete ? 'Work complete' : 'No estimate';
  const n = Math.max(1, Math.round(p.hours));
  const duration =
    n >= 48 ? Math.floor(n / 24) + 'd ' + (n % 24 ? (n % 24) + 'h' : '') : n === 1 ? '1 hour' : n + ' hours';
  return (p.sim ? '' : 'About ') + duration.trim() + ' left';
}
const cowork = [
  [
    'Adding waterfront checkpoints',
    'Syncing the leaderboard',
    'Testing private invitations',
    'Checking controller support'
  ],
  ['Drawing garden plots', 'Adding a shared pantry', 'Planting the first crops', 'Checking storage limits'],
  ['Recording kick samples', 'Exporting a first mix', 'Testing phone playback', 'Editing a snare sound'],
  ['Saving trail markers', 'Checking map downloads', 'Sharing a route', 'Marking road closures']
];
const peerText = (art, peer) => cowork[art][peer + 2 * (Math.floor(Date.now() / 12000) % 2)];
const creditCost = (r) => (r.frequency === 'Once' || r.released ? 1 : 5);
const creditUse = (state) => Object.values(state.runs).reduce((sum, r) => sum + creditCost(r), 0);
const creditLabel = (freq, limit) =>
  (freq === 'Once' ? '1 demo credit for one task.' : 'Up to 5 demo credits for this version.') +
  ' Keep ' +
  limit +
  ' of 100 credits across all projects.';

const stats = (p) =>
  `<div class="stats"><span>${icon('users', 17)} ${ppl(p)}</span><span title="${p.sim ? 'Estimated release' : 'Estimated time to merge remaining work. Public release is separate.'}">${time(p)}</span></div>`;
const field = (label, name, value, max = 100, required = true) =>
  `<label>${label}<input ${required ? 'required ' : ''}${name === 'repo' ? 'placeholder="github.com/owner/project" autocapitalize="off" spellcheck="false" ' : ''}name="${name}" value="${e(value)}" maxlength="${max}" autocomplete="off"></label>`;
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

export function mountProjects(root, api) {
  const demo = !!api.demo,
    key = demo ? 'swarm.projects.v1.demo' : api.storageKey;
  let state = read(key, { runs: {}, created: [], agent: demo ? 'codex' : 'claude', limit: '20', frequency: 'Once' }),
    toast = '',
    noticeTimer,
    network = [],
    facts = {},
    bring = '',
    undone = [],
    loading = !demo;
  if (!demo) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};
    state.runs = state.runs && typeof state.runs === 'object' ? state.runs : {};
    state.created = [];
    state.followed = Array.isArray(state.followed) ? state.followed : [];
    state.sent = state.sent && typeof state.sent === 'object' ? state.sent : {};
    state.agent = Object.hasOwn(providers, state.agent) ? state.agent : 'claude';
    state.connected = false;
  }
  let query = params(),
    view,
    items = [],
    current,
    more = false,
    choices = {};
  let beat = 0;
  let offers = {}; // cleared on navigation, which also scrolls
  const save = () => {
    try {
      const persisted = demo ? state : { agent: state.agent, runs: state.runs, followed: state.followed, sent: state.sent, brought: state.brought };
      localStorage.setItem(key, JSON.stringify(persisted));
    } catch {
      flash('Storage unavailable. Keep this tab open.');
    }
  };
  const get = (k) => query.get(k) || '';
  const sameControl = (x) => x?.matches('button,a[href],select') ? JSON.stringify([x.tagName, x.id, x.getAttribute('href'), { ...x.dataset }]) : '';
  const link = (v, params = {}) => {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    return url.href + addressFor(new URLSearchParams({ view: v, ...params }));
  };
  // The bare URL switches to My projects after the first follow. Pin the current page for refresh and Back.
  const pinView = () => {
    if (get('view')) return;
    query.set('view', view);
    history.replaceState({}, '', link(view, Object.fromEntries(query)));
  };
  const to = (v, params = {}, replace = false) => {
    toast = '';
    pinView();
    const held = !!root.querySelector(':focus');
    let url = link(v, params);
    history[replace ? 'replaceState' : 'pushState']({}, '', url);
    query = new URLSearchParams(local ? new URL(url).hash.slice(1) : new URL(url).search);
    more = false;
    choices = {};
    offers = {};
    undone = [];
    render();
    // A new page starts at its heading, so the keyboard and screen readers continue from there.
    if (held) focusHeading();
    window.scrollTo(0, 0);
  };
  const update = (props, replace = false) => {
    for (let [k, v] of Object.entries(props))
      if (v) query.set(k, v);
      else query.delete(k);
    history[replace ? 'replaceState' : 'pushState']({}, '', addressFor(query));
    render();
  };
  const flash = (msg, prompt) => {
    toast = e(msg) + (prompt ? ' <button class="inline" data-copy="' + e(prompt) + '" data-feedback="Prompt copied. Paste it into your agent.">Copy prompt</button>' : '');
    const t = root.querySelector('#notice');
    if (t) t.innerHTML = toast;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      toast = '';
      const t = root.querySelector('#notice');
      if (t) t.textContent = '';
    }, prompt ? 15000 : 4500);
  };
  // One click spends quota and publishes, so the exact task and its terms sit beside the button.
  const startButton = (p, label, cl) =>
    `<div class="start"><b>${e(p.task)}</b><p id="${e('terms-' + p.id)}">${e(p.terms(state.agent))}</p><button class="${cl}" data-act="join" data-id="${e(p.id)}" data-ref="${e(p.ref)}" aria-label="${e(label + ': ' + p.task)}" aria-describedby="${e('terms-' + p.id)}">${label}</button></div>`;
  // Note when each start button appeared, changed or moved, so a click aimed at the old page starts nothing.
  const watchOffers = (scrolled) => {
    if (document.hidden) return; // nobody is reading it yet
    const page = root.getBoundingClientRect(),
      last = offers;
    offers = {};
    for (const el of root.querySelectorAll('.start')) {
      const b = el.querySelector('button'),
        at = b.getBoundingClientRect(),
        place = [Math.round(at.x - page.x), Math.round(at.y - page.y)],
        drawn = JSON.stringify([b.dataset.ref, el.textContent, place]),
        same = scrolled !== true && last[b.dataset.id]?.drawn === drawn;
      offers[b.dataset.id] = same ? last[b.dataset.id] : { drawn, since: Date.now() };
    }
  };
  function focusHeading() {
    const h = root.querySelector('main h1');
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
  const join = (p, featured = false) => {
    let r = state.runs[p.id],
      cl = featured ? 'primary' : 'surface';
    if (r && demo && finished(r)) return nav('release', 'View credit', { id: p.id }, cl);
    if (r && !demo && r.retryable && p.eligible)
      return nav('setup', 'Check contribution', { id: p.id, ref: p.ref }, cl);
    if (r && (demo || !r.finished || !p.eligible))
      return nav('mine', r.active ? 'View progress' : 'View contribution', { id: p.id }, cl);
    if (!demo) {
      if (!p.eligible && !p.previewTask) {
        if (facts.checking && p.available && !p.known) return '<button class="' + cl + '" disabled>Checking tasks…</button>';
        return follow(p, 'surface');
      }
      const agent = state.agent, name = providers[agent];
      if (state.connected && p.eligible)
        return startButton(p, (r ? 'Start next task with ' : 'Start with ') + name, cl);
      if (api.desktop) {
        const open = p.open(agent);
        const task = p.previewTask?.title || p.task;
        const attrs = `class="${cl}" data-join data-id="${e(p.id)}" title="${e(p.eligible ? task : 'Check availability first: ' + task)}"`;
        if (open)
          return `<a ${attrs} data-open href="${e(open)}">${providerIcon(agent)}Contribute with ${name}</a>`;
        return `<button ${attrs} data-copy="${e(p.prompt(agent))}" data-feedback="Prompt copied. Paste it into ${name}.">${providerIcon(agent)}Copy prompt for ${name}</button>`;
      }
      return button('Contribute', 'join', cl, p.id);
    }
    let action = 'Contribute';
    if (state.connected) action += creditCost(state) === 1 ? ' 1 credit once' : ' 5 credits until release';
    return button(action, 'join', cl, p.id);
  };
  const projectLink = (p, label, cl = 'plain', tab = '') =>
    nav('project', label, { id: p.id, ...(tab ? { tab } : {}) }, cl);
  function header() {
    const shownAgent = view === 'setup' && Object.hasOwn(providers, get('agent')) ? get('agent') : state.agent;
    const navs = [
      ['explore', 'Explore'],
      ['mine', 'My projects'],
      ['activity', 'Activity']
    ];
    return `<header class="shell"><div class="wrap bar">
 ${nav('explore', '<span class="mark"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>Swarm', {}, 'brand')}${demo ? '<span class="mode" title="Projects and credits are simulated">Demo</span>' : ''}
 <nav>${navs.map(([v, s]) => nav(v, s, {}, (view === v ? 'active' : '') + ' plain')).join('')}</nav>
 <div class="right">${nav('create', icon('plus') + 'Create project', {}, 'plain add')}
 <button class="plain provider" aria-label="${e(providers[shownAgent])} contribution settings" data-go="setup" data-params="{}">${providerIcon(shownAgent)}<span>${e(providers[shownAgent])}</span>${icon('chevron-down', 15)}</button>
 </div></div></header>`;
  }
  function gallery(list) {
    return `<div class="gallery ${!demo && list.length === 3 ? 'three' : ''}">${list.map((p, i) => `<article>${projectLink(p, cover(p) + '<span class="heading">' + e(p.name) + icon('chevron-right') + '</span><span class="version">' + e(version(p)) + '</span><span class="goal">' + e(p.goal) + '</span><span class="progress">' + meter(p, 34) + p.pct + '%</span>' + stats(p), 'tile')}${p.sessionCount === 0 ? summary(p) : ''}${join(p, !i)}</article>`).join('')}</div>`;
  }
  function rows(list, mine = false) {
    return `<div class="table"><div class="cols labels"><span>Project</span><span>${mine ? 'Your AI' : 'Next version'}</span><span>Progress</span><span>Working now</span><span>Time left</span></div>${list
      .map((p, i) => {
        const run = state.runs[p.id],
          active = get('id') === p.id;
        const status = mine ? (run ? runStatus(p, run) : demo ? 'Created by you' : sentStatus(p) || 'Following') : p.goal;
        return `<div class="row ${active ? 'selected' : ''}"><button class="cols" data-act="select" data-id="${e(p.id)}" aria-expanded="${active}"><span class="rowname">${cover(p)}<b>${e(p.name)}</b>${icon(active ? 'chevron-down' : 'chevron-right', 16)}</span><span class="rowgoal">${mine ? (run ? providerIcon(run.agent) : '') : '<b>' + e(p.v) + '</b>'} <span>${e(status)}</span></span><span class="progress">${meter(p, 30)} ${p.pct}%</span><span class="rcount">${p.sim ? fmt(p.count) + ' <span class="mob">working</span>' : ppl(p)}</span><span class="rtime">${time(p).replace(' left', '')}</span></button>${mine && run ? control(p, run) : join(p, !mine && i === 0)}</div>
 ${active ? '<div class="expand"><div><h2>' + e(p.name) + '</h2><p>' + e(mine ? version(p) + '  ' + p.goal : p.benefits.slice(0, 3).join('. ')) + '</p></div><div class="tools">' + projectLink(p, 'View project ' + icon('arrow-right')) + invites(p, 'surface') + '</div></div>' : ''}${active && mine ? (demo ? (run ? personal(p, run) : '') : livePersonal(p, run)) : ''}`;
      })
      .join('')}</div>`;
  }
  // A request handed to an AI app says nothing back, so report only what GitHub shows for that task.
  function sentStatus(p) {
    const sent = state.sent?.[p.id];
    if (!sent || typeof sent.title !== 'string') return '';
    const now = p.taskState?.(sent.ref);
    const name = '“' + sent.title + '”';
    if (now?.state === 'w') return name + ' is being worked on' + (now.who ? ' by ' + now.who : '');
    if (now?.state === 'r') return name + ' has an open pull request';
    if (now?.state === 'm') return name + ' is merged';
    if (sent.handed === false) return name + (api.desktop ? ' is saved. Send the prompt in ' + (providers[sent.agent] || 'your AI') + ' to start.' : ' is saved. Start it from your computer.');
    return name + ' sent to ' + (providers[sent.agent] || 'your AI') + ' ' + ago(sent.at) + '. It shows here once your AI claims it.';
  }
  function follow(p, cl = 'plain') {
    return button(state.followed.includes(p.id) ? 'Unfollow project' : 'Follow project', 'watch', cl, p.id);
  }
  function livePersonal(p, r) {
    const pull =
      Number.isSafeInteger(r?.pr) && r.pr > 0
        ? '<a class="surface" href="' + e(p.repositoryUrl) + '/pull/' + r.pr + '">View your change</a>'
        : '';
    return (
      '<section class="team">' +
      (r?.title ? '<h2>' + e(r.title) + '</h2>' : '') +
      '<div class="tools">' +
      pull +
      (r && (r.finished || r.retryable) && p.eligible ? join(p, true) : '') +
      follow(p) +
      '</div>' +
      (p.live.length ? feed([p], 2, true) : '') +
      '</section>'
    );
  }
  function runStatus(p, r) {
    if (!r) return '';
    if (!demo) return r.status;
    if (waiting(r)) return (r.following ? 'Following version ' + p.v + '. ' : '') + 'Waiting for the next task';
    if (finished(r)) return r.following ? 'Accepted. Following version ' + p.v : 'Contribution accepted';
    if (!r.active) return 'Paused';
    return assignment(p);
  }
  function control(p, r) {
    if (!demo) return '<a class="surface" href="' + e(p.url) + '">Project tools</a>';
    if (finished(r)) return nav('release', 'View credit', { id: p.id }, 'surface');
    return button(r.active ? icon('pause', 16) + 'Pause' : icon('play', 16) + 'Resume', 'toggle', 'surface', p.id);
  }
  // What is happening right now, on every page a visitor lands on. It keeps one height, so buttons below never move.
  function beats() {
    const all = items.flatMap((p) => (p.live || []).map((a) => ({ p, ...a, active: a.active || demo })));
    const active = all.filter((a) => a.active);
    return (active.length ? active : all.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))).slice(0, 5);
  }
  const beatLine = (a) =>
    a ? `<b>${e(a.who)}</b> <span>${progress(a)}</span> <em>${e(a.p.name)}</em>${a.active ? '' : ' ' + stamp(a.at)}` : '';
  function strip() {
    const partial = !demo && facts.active == null && facts.observedActive != null;
    const active = demo ? items.reduce((n, p) => n + (p.count || 0), 0) : facts.active ?? facts.observedActive;
    const line = beats();
    const status = loading || (active == null && facts.checking && !line.length)
        ? 'Checking GitHub'
        : active == null
          ? 'Activity unavailable'
          : active
            ? (partial ? 'At least ' : '') + fmt(active) +
              (active === 1 ? ' agent' : demo ? ' agents' : ' sessions') + ' working now'
            : partial ? 'Some activity unavailable' : 'Quiet right now';
    const totals = demo
      ? []
      : [
          facts.merged && fmt(facts.merged) + ' changes merged',
          facts.review && fmt(facts.review) + ' in review'
        ].filter(Boolean);
    return `<div class="pulsebar${active ? ' on' : ''}"><button data-go="activity" data-params="{}" aria-label="${e(status)}. See all activity"><i></i>${e(status)}</button><p id="beat">${beatLine(line[beat % (line.length || 1)]) || (loading ? 'Reading live activity…' : 'Your change could be the next one here.')}</p>${totals.length ? '<span class="totals">' + totals.join('<i></i>') + '</span>' : ''}</div>`;
  }
  // Rows that point at a pull request open it from the Activity views. Elsewhere they open the project.
  const opensChange = (a) =>
    !demo && Number.isSafeInteger(a.pr) && a.pr > 0 && (view === 'activity' || (view === 'project' && get('tab') === 'activity'));
  function feed(all, limit = 3, peersOnly = false, only) {
    const activity = all.flatMap((p) =>
      [
        ...(demo && !peersOnly && state.runs[p.id]
          ? [{ who: 'Your ' + providers[state.runs[p.id].agent], own: true, text: runStatus(p, state.runs[p.id]) }]
          : []),
        ...(p.live || [])
      ].map((a) => ({ p, ...a }))
    ).filter((a) => only === undefined || !!a.active === only);
    if (!demo)
      activity.sort(
        (a, b) =>
          Number(!!b.active) - Number(!!a.active) ||
          Number(!!b.own) - Number(!!a.own) ||
          (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)
      );
    return (
      activity
        .slice(0, limit)
        .map((a) => {
          const when = demo ? '' : stamp(a.at, a.active && signalId(a.p, a));
          if (!demo && a.active) {
            const task = a.url ? `<a class="inline" href="${e(a.url)}">${e(a.text)}</a>` : e(a.text);
            const project = all.length > 1 || view === 'activity' || view === 'explore' ? '<span class="of">' + e(a.p.name) + '</span>' : '';
            const compact = view === 'explore';
            const heading = compact ? identity(a, true) : task;
            const detail = compact ? task : identity(a);
            return `<div class="event">${face(a.who, true)}<b>${heading}</b><span>${detail} · ${progress(a, true)}</span>${when}${project}</div>`;
          }
          const content = `${face(a.who, a.active)}<b>${e(a.who)}</b><span ${a.peer != null ? 'data-peer="' + a.p.art + ',' + a.peer + '"' : ''}>${progress(a)}</span>${when}${all.length > 1 || view === 'activity' || view === 'explore' ? '<span class="of">' + e(a.p.name) + '</span>' : ''}`;
          if (opensChange(a)) {
            return (
              '<a class="event" href="' +
              e(a.p.repositoryUrl) +
              '/pull/' +
              a.pr +
              '">' +
              content +
              icon('external-link', 15) +
              '</a>'
            );
          }
          return view === 'project' && get('tab') === 'activity'
            ? '<div class="event">' + content + '</div>'
            : projectLink(a.p, content + icon('chevron-right', 17), 'event', 'activity');
        })
        .join('') || (only ? '' : '<p>No recent updates.</p>')
    );
  }
  function explore() {
    const wanted = demo || !get('q').includes('/') ? null : repository(get('q'));
    const list = filterProjects(items, get('q'), get('category'), get('sort')),
      table = get('layout') === 'queue';
    const cats = [...new Set(items.map((p) => p.category))];
    const shown = list.slice(0, more ? list.length : 8);
    return `<div class="title"><div class="lede"><h1>Build something too big for one person.</h1><p>Pick a project. Give your AI one task. Build the rest with people you’ve never met.</p></div><div class="tools"><label class="search">${icon('search')}<input type="search" id="find" aria-label="Search projects" placeholder="Search projects" value="${e(get('q'))}"></label>
 <div class="switch"><button aria-label="Gallery" ${tag('layout', 'gallery', !table)}>${icon('grid-2x2')}</button><button aria-label="Queue" ${tag('layout', 'queue', table)}>${icon('list')}</button></div></div></div>
 ${strip()}
 <div class="filters"><div class="tabs">${['', ...cats].map((s) => `<button ${tag('category', s, get('category') === s)}>${e(s || 'All projects')}</button>`).join('')}</div>
 <select id="sort" aria-label="Sort projects">${[
   ['', 'Featured'],
   ['people', 'Most people'],
   ['soon', 'Finishing soon'],
   ['progress', 'Most complete']
 ]
   .map(([k, s]) => `<option value="${k}" ${k === get('sort') ? 'selected' : ''}>${s}</option>`)
   .join('')}</select></div>
 ${loading ? '<div class="gallery skeleton" aria-label="Loading projects">' + '<div></div>'.repeat(4) + '</div>' : !items.length ? '<h2>Projects unavailable</h2><a href="?board=1">Open board tools</a>' : !list.length ? (others().includes('class="other"') ? '<h2>Not on Swarm yet. See the match below.</h2>' : '<h2>No matches</h2>') + '<div class="tools after">' + (wanted ? button('Bring in ' + e(wanted), 'bring', 'primary', wanted) : '') + nav('explore', 'Clear filters', table ? { layout: 'queue' } : {}, 'surface') + '</div>' : table ? rows(shown) : gallery(shown)}
 ${shown.length < list.length ? button('Show more', 'more') : ''}
 ${demo || loading || facts.active == null || facts.checking || !items.some((p) => p.available && p.known) || items.some((p) => p.eligible) ? '' : '<p class="invited"><span>Every open task is taken right now. Follow a project to come back to it, <a class="inline" href="https://github.com/serg1210/swarm/issues">suggest a task</a>, or bring your own project below.</span></p>'}
 ${demo ? '' : bringForm() + others()}
 ${list.some((p) => p.live?.length || (demo && state.runs[p.id])) ? '<section class="now"><div class="title"><h2>Latest changes</h2>' + nav('activity', 'All activity ' + icon('arrow-right', 16)) + '</div>' + feed(list, 3) + '</section>' : ''}`;
  }
  // Projects that are not in the registry yet: the visitor's own first, then reviewed community listings.
  function others(own = false) {
    if (demo) return '';
    const known = new Set(items.map((p) => p.repo?.toLowerCase()));
    const mine = savedProjects(state.brought).filter((x) => !known.has(x.repo));
    const community = own ? [] : (api.community || []).filter((x) => !known.has(x.repo) && !mine.some((m) => m.repo === x.repo));
    const says = {
      draft: 'Not requested yet. Finish on GitHub to add it',
      sent: 'Request opened. Finish it on GitHub, or open this to check',
      pending: 'Waiting for a maintainer to review it',
      closed: 'The request was closed',
      community: 'Open issues you can explore'
    };
    const row = (x, yours) =>
      `<div class="other"><a class="event" href="?${e(new URLSearchParams({ project: x.repo, repositoryId: x.id }))}#project-preview">${face(x.repo.split('/')[1], yours)}<b>${e(x.repo)}</b><span>${says[x.state] || says.community}</span><span class="of">${own ? '' : yours ? 'Yours' : 'Community'}</span>${icon('chevron-right', 17)}</a>${own ? button('Remove', 'forget', 'plain', x.repo) : ''}</div>`;
    const q = own ? '' : get('q').trim().toLowerCase();
    if (!own && get('category')) return '';
    const found = (x) => x.repo.includes(q);
    const list = [...mine.filter(found).map((x) => row(x, true)), ...community.filter(found).map((x) => row(x, false))];
    const undo = own && undone.length ? `<p class="invited"><span>${e(undone.map((x) => x.repo).join(', '))} removed. ${button('Undo', 'undo', 'inline')}</span></p>` : '';
    return list.length || undo ? `<section class="others"><h2>${own ? 'Projects you brought in' : 'More GitHub projects'}</h2>${list.join('')}${undo}</section>` : '';
  }
  // Paste any public repository. The next page checks it and shows its open work at once.
  function bringForm() {
    return `<form id="bring" class="bring"><div><h2>Who could help build your idea?</h2><p>Share your GitHub project so other builders can find a task and join you.</p></div>
 <div class="bringrow">${icon('github', 20)}<input name="repo" id="bring-repo" aria-label="GitHub project link" placeholder="github.com/owner/project" value="${e(bring)}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="150"><button class="primary">Bring it in</button></div><p id="error" role="alert"></p></form>`;
  }
  function liveRelease(p) {
    const build = p.release;
    const links = build?.withdrawn
      ? '<p>Public build withdrawn</p>'
      : build?.url
        ? '<a class="surface" href="' +
          e(build.url) +
          '" target="_blank" rel="noopener noreferrer">' +
          (build.verified ? 'Open release' : 'Try unverified preview') +
          icon('arrow-right') +
          '</a>'
        : '';
    const date =
      p.targetDate && !build?.verified && !build?.withdrawn
        ? '<p>Release target ' +
          e(new Date(p.targetDate).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' })) +
          '</p>'
        : '';
    const activity = p.live.some((a) => a.active) ? '<div class="presence">' + feed([p], 1, true) + '</div>' : '';
    return date + links + activity;
  }
  function about(p) {
    const selected = get('tab') || 'release';
    const tabs = [
      ['release', version(p)],
      ['activity', 'Activity']
    ];
    if (p.current) tabs.push(['preview', 'Try preview']);
    let inner =
      selected === 'preview' && p.current
        ? preview(p)
        : selected === 'activity'
          ? feed([p], 8)
          : `<h2>${e(p.sim ? (p.hours ? 'Expected ' + new Date(Date.now() + p.hours * 3600000).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : 'No date yet') : p.complete ? 'Completed work' : 'Planned changes')}</h2>
 ${(p.custom ? [] : p.benefits)
   .slice(0, more ? p.benefits.length : 3)
   .map((t) => '<p class="feat">' + e(t) + '</p>')
   .join('')}${p.benefits.length > 3 && !more ? button('Show more', 'more', 'plain') : ''}
 ${!demo ? liveRelease(p) : p.sim && p.live?.length ? '<div class="presence">' + feed([p], 1, true) + '</div>' : p.custom ? '<p>Invite someone to build the first change with you.</p>' : ''}`;
    const changed = !demo && get('via') === 'invite' && get('version') && get('version') !== p.v;
    return `${changed ? '<p class="invited">This project has moved on since the invitation. Here is its current status.</p>' : get('via') === 'invite' ? '<p class="invited">You’re invited to help build ' + e(p.name) + (p.v ? ' ' + e(p.v) : '') + '. ' + (state.runs[p.id] ? 'You’ve already joined.' : demo && get('credit') === 'accepted' ? 'Your inviter helped with ' + e(assignment(p).toLowerCase()) + '. Join the next task.' : 'Take one task with your AI and build alongside people you’ve never met.') + '</p>' : ''}<div class="project"><div><div class="title"><h1>${e(p.name)}</h1>${invites(p, 'plain')}</div>${cover(p)}<div class="progress">${meter(p, 50)}${p.pct}%</div>${stats(p)}${summary(p)}</div>
 <div class="details"><h1>${e(p.goal)}</h1>
 <div class="tabs">${tabs.map(([k, label]) => `<button ${tag('tab', k, k === selected)}>${e(label)}</button>`).join('')}</div>
 <section class="inner">${inner}</section>
 ${!p.sim && !p.eligible && !p.complete ? '<p class="availability">' + (!p.available ? 'Automated contributions are unavailable for this repository.' : !p.known ? 'Waiting for current GitHub activity.' : 'No tasks are open right now.') + '</p>' : ''}
 <div class="tools">${p.eligible || p.sim || p.previewTask || state.runs[p.id] ? join(p, selected !== 'preview' || p.art !== 0) : ''}${!p.sim ? '<a class="surface" href="' + e(p.url) + '">Project tools ' + icon('arrow-right') + '</a>' + follow(p) : ''}</div>
 ${demo ? '' : '<a class="repo" href="' + e(p.repositoryUrl) + '">' + e(p.repo) + icon('arrow-right', 16) + '</a>'}
 </div></div>`;
  }
  function create() {
    const github = get('tab') ? get('tab') === 'github' : !demo;
    const optional = !demo && github;
    return `<h1>Create a project</h1><div class="duo"><form id="create"><div class="tabs">${(demo ? ['idea', 'github'] : ['github', 'idea']).map((k) => `<button type="button" ${tag('tab', k, github === (k === 'github'))}>${k === 'github' ? 'From GitHub' : 'From an idea'}</button>`).join('')}</div>
 ${github ? field('GitHub link', 'repo', bring, 150) : field('Project name', 'name', '', 72)}
 ${optional ? '<details><summary>Add a goal (optional)</summary>' : ''}${field(github ? 'Next version' : 'First version', 'v', optional ? '' : '0.1', 14, !optional)}${field('What will people be able to do?', 'goal', '', 160, !optional)}${optional ? '</details>' : ''}
 <p id="error" role="alert"></p><button class="primary">${demo ? 'Create project' : github ? 'Check project' : 'Draft on GitHub'}</button>
 ${demo ? '' : '<p>' + (github ? 'Any public repository. You see its open work next. Nothing is published until you say so on GitHub.' : 'GitHub opens with the name and description filled in. Select Create repository there, then paste its link here to bring it in.') + '</p>'}</form>
 <div class="projectcard"><h2>Project preview</h2><div class="cover monogram" id="previewName">Your project</div><p id="previewText"></p></div></div>`;
  }
  function setup(p) {
    const agent = Object.hasOwn(providers, get('agent')) ? get('agent') : state.agent;
    if (!demo) {
      if (p && get('ref') && get('ref') !== (p.eligible ? p.ref : p.previewTask?.ref)) {
        return '<h1>Task availability changed</h1><p>If you just started it, follow it on the project page.</p>' + projectLink(p, 'Check project', 'primary');
      }
      const joined = p && state.sent[p.id] && state.followed.includes(p.id) && !state.runs[p.id];
      return (joined ? '<p class="invited">' + icon('circle-check', 18) + '<span>' + (state.sent[p.id].handed === false ? e(p.name) + ' is in My projects. ' + (api.desktop ? 'Follow the steps below to start. ' : 'Finish on your computer. ') : 'You joined ' + e(p.name) + '. ') + nav('mine', state.sent[p.id].handed === false ? 'See it' : 'Follow it in My projects', { id: p.id }, 'inline') + '</span></p>' : '') + api.setup(p, agent, p && state.runs[p.id]);
    }
    const freq = choices.freq || state.frequency,
      limit = choices.limit || state.limit;
    return `<h1>${p ? 'Contribute to ' + e(p.name) : state.connected ? 'Contribution settings' : 'Set up contributions'}</h1><div class="duo contribute"><form id="setup">
 <h2>Choose your AI</h2><div class="tools">${Object.entries(providers)
   .map(([k, n]) => `<button type="button" ${tag('agent', k, k === agent)}>${providerIcon(k)}${n}</button>`)
   .join('')}</div>
 <label>When you contribute<select name="freq">${['Once', 'Until this version ships'].map((f) => `<option ${f === freq ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
 <label>Keep in reserve<select name="limit">${['20', '40', '60', '80'].map((f) => `<option value="${f}" ${f === limit ? 'selected' : ''}>${f}% of my credits</option>`).join('')}</select></label>
 <p id="cost" aria-live="polite">${creditLabel(freq, limit)}</p>
 <p>This demo uses no real credits and publishes nothing.</p>
 <button class="primary">${p ? 'Connect and contribute' : state.connected ? 'Save settings' : 'Connect ' + providers[agent]}</button></form>
 <div>${p ? cover(p) + '<h2>' + e(p.goal) + '</h2>' : ''}<p>Your AI prepares a change and checks it. On a connected project, the change may be public under your GitHub name.</p></div></div>`;
  }
  function invitation(p) {
    const params = { id: p.id, via: 'invite', version: p.v };
    if (demo) return link('project', { ...params, ...(finished(state.runs[p.id]) ? { credit: 'accepted' } : {}) });
    // Share the public project even from a preview, without any local session parameters.
    const direct = api.site + '?' + new URLSearchParams({ view: 'project', ...params });
    return shareAddress(api.site, p.id, direct, p.v);
  }
  function invites(p, style) {
    if (demo) return nav('invite', icon('link') + 'Invite people', { id: p.id }, style);
    const url = invitation(p);
    const card = Object.hasOwn(shareCards, p.id) && shareCards[p.id];
    return `<span class="invites"><a class="${style}" href="${e(xInvite(p, url))}" target="_blank" rel="noopener noreferrer" title="Open a draft in a new tab">${icon('share-2', 17)}Invite people on X</a>
      <button class="plain" aria-label="Copy invitation link" title="Copy invitation link" data-copy="${e(url)}">${icon('link', 18)}</button>
      ${card ? `<a class="save-card" href="./join/${card.slug}.png" download="${card.slug}-swarm.png" aria-label="Download project image" title="Download project image">${icon('arrow-down', 18)}</a>` : ''}</span>`;
  }
  function inviteView(p) {
    const extra = Math.max(1, Math.min(p.count || 1, Math.round(Number(get('extra')) || 10))),
      estimate = forecastScenario(p, extra);
    const address = invitation(p);
    const copy = local ? new URL(address).hash : address;
    return `<h1>Invite people to ${e(p.name)}</h1><div class="duo"><div>${cover(p)}<h2>${e(p.goal)}</h2><p>${e(version(p))}</p></div><div><h2>${estimate ? 'How much sooner?' : 'Share this version'}</h2>
 ${
   estimate
     ? `<p>${time(p)} with ${fmt(p.count)} people working now.</p>
 <label>Additional people<input id="extra" type="range" min="1" max="${p.count}" value="${extra}"></label>
 <h2 id="scenario">${fmt(extra)} more could finish ${acceleration(p, extra)}</h2><p>Illustrative estimate. Work can run in parallel, but review still takes time.</p>`
     : ''
 }
 <div class="tools">${demo ? '' : `<a class="surface" target="_blank" rel="noopener noreferrer" href="${e(xInvite(p, address))}">Invite people on X</a>`}<button class="primary" data-copy="${e(copy)}" ${local ? 'data-feedback="Demo invitation copied. Append it to your copy of Swarm.html."' : ''}>Copy invitation${local ? ' code' : ' link'}</button><a class="plain" href="${e(address)}">Preview invitation ${icon('arrow-right')}</a></div></div></div>`;
  }
  function mine() {
    const a = items.filter(
      (p) => state.runs[p.id] || state.created.includes(p.id) || state.followed?.includes(p.id)
    );
    if (loading) return '<h1>My projects</h1><div class="skeleton" aria-label="Loading projects"><div></div></div>';
    return `<div class="title"><h1>My projects</h1>${nav('setup', icon('settings') + (demo ? 'Contribution limits' : 'Connection settings'))}</div>${strip()}${others(true)}${a.length ? rows(a, true) : '<div class="empty"><h2>Your first project goes here</h2><p>Contribute to one below and it appears here with its live progress.</p></div>' + gallery([...items].sort((x, y) => Number(!!y.eligible) - Number(!!x.eligible)).slice(0, 3)) + '<div class="tools after">' + nav('explore', 'Explore projects', {}, 'surface') + nav('create', icon('plus') + 'Bring your own', {}, 'plain') + '</div>'}
 `;
  }
  function personal(p, r) {
    const step = stage(r);
    return `<section class="team"><div class="title"><h2>${e(sharedGoal(p))}</h2>
 ${finished(r) ? nav('release', 'View release preview', { id: p.id }, 'primary') : r.active ? button('Simulate acceptance', 'finish', 'surface', p.id) : ''}</div>
 <p role="status">${r.active ? e(providers[r.agent]) + ' is contributing. ' : ''}${creditCost(r)} ${creditCost(r) === 1 ? 'credit' : 'credits'} for ${e(p.name)}. ${creditUse(state)} of 100 demo credits committed across all projects.</p>
 ${waiting(r) ? '<p>One credit used. Four reserved until another task opens or this version ships.</p>' + button('Release remaining credits', 'cancel', 'plain', p.id) : ''}
 <div class="steps" aria-label="Your task progress">${steps.map((t, i) => '<span data-step="' + i + '" class="' + (i <= step ? 'done' : '') + '">' + e(t) + '</span>').join('')}</div>
 ${p.live?.length ? '<h3>Working with you</h3>' + feed([p], 2, true) : ''}</section>`;
  }
  function builders() {
    if (demo || !facts.people?.length) return '';
    return `<aside><h2>People building</h2><ol class="people">${facts.people.map((x) => `<li>${face(x.who)}<span><b>${e(x.who)}</b>${fmt(x.tasks)} ${x.tasks === 1 ? 'task' : 'tasks'} merged</span></li>`).join('')}<li class="you">${face('?')}<span><b>You</b>One merged task puts you here</span></li></ol>${nav('explore', 'Pick your first task', {}, 'surface')}</aside>`;
  }
  function release(p) {
    const r = state.runs[p.id];
    if (!finished(r))
      return '<h1>Contribution pending</h1>' + nav('mine', 'View progress', { id: p.id }, 'primary');
    return `<h1>Release preview</h1><div class="duo"><div>${cover(p)}<h2>${e(p.name)} ${e(p.v)}</h2><p>${e(p.goal)}</p></div><div><h2>Your change was accepted</h2><p>Your ${providers[r.agent]} finished ${e(assignment(p).toLowerCase())}.</p><div class="progress change">${meter(p)}${p.pct - 1}% ${icon('arrow-right', 16)} ${p.pct}%</div>
 <p>${e(sharedGoal(p))} moved one percentage point closer in this demo. ${p.hours ? 'About ' + time(p) + '.' : 'No release date yet.'}</p>
 ${waiting(r) ? '<p>One credit used. Four still reserved. Work resumes when the team opens another task. No start time yet.</p>' + button('Release remaining credits', 'cancel', 'plain', p.id) : ''}
 <div class="tools">${button(r.following ? 'Unfollow version ' + e(p.v) : 'Follow version ' + e(p.v), 'follow', 'surface', p.id)}${r.following ? nav('mine', 'Following in My projects', { id: p.id }) : ''}</div>
 <div class="tools">${nav('invite', 'Invite people to help', { id: p.id }, 'surface')}${nav('explore', 'Find another project', {}, 'plain')}</div>
 ${p.current ? preview(p) : ''}</div></div>`;
  }
  function render() {
    view =
      get('view') ||
      (Object.keys(state.runs).length || state.created.length || state.followed?.length ? 'mine' : 'explore');
    let created = demo ? state.created.map(unpack).filter(Boolean) : [];
    items = [
      ...created,
      ...(demo
        ? samples.map((p, i) => ({
            ...p,
            live: [
              { who: ['Mika', 'Sam', 'Alex', 'Jules'][i], peer: 0, text: peerText(i, 0) },
              { who: ['Lena', 'Jo', 'Kit', 'Kai'][i], peer: 1, text: peerText(i, 1) }
            ]
          }))
        : network)
    ];
    current = items.find((p) => p.id === get('id')) || (demo ? unpack(get('id')) : null);
    if (current && !items.includes(current)) items.push(current);
    if (!demo) api.select(current?.id || null);
    for (const p of items) {
      if (p.sim && state.runs[p.id]?.active) p.count++;
      if (p.sim && finished(state.runs[p.id])) p.pct = Math.min(99, p.pct + 1);
    }
    let page = '';
    if (!demo && !loading && !items.length && view !== 'create')
      page =
        '<h1>Projects unavailable</h1><div class="tools">' +
        button('Retry', 'retry', 'primary') +
        '<a href="?board=1">All board tools</a></div>';
    else if (loading && view !== 'explore' && view !== 'create' && view !== 'mine')
      page = '<div class="duo skeleton" aria-label="Loading project"><div></div><div></div></div>';
    else if (view === 'setup' && facts.checking && current?.available && !current.known && !current.previewTask)
      page = '<h1>' + e(current.name) + '</h1><p role="status">Checking which task is open…</p><div class="duo skeleton"><div></div><div></div></div>';
    else if (view === 'explore') page = explore();
    else if (view === 'mine') page = mine();
    else if (view === 'setup') page = setup(current);
    else if (view === 'create') page = create();
    else if (view === 'activity') {
      const total = items.reduce((n, p) => n + (demo
        ? (p.live?.length || 0) + Number(!!state.runs[p.id])
        : (p.live || []).filter(a => !a.active).length), 0);
      page =
        '<div class="title"><div class="lede"><h1>Activity</h1><p>' + (demo ? 'Simulated sessions and recent changes.' : 'Live sessions and recent changes observed on GitHub.') + '</p></div>' + nav('explore', 'Join a project', {}, 'primary') + '</div>' +
        strip() +
        '<div class="board"><div>' +
        (demo ? '' : '<h2>Happening now</h2>' + (feed(items, Infinity, false, true) || '<div class="empty"><p>' + (loading || facts.checking ? 'Checking GitHub for who is working.' : facts.active == null ? 'Activity unavailable. This page keeps trying.' : 'No active sessions reported.') + '</p></div>') + '<h2>Recent changes</h2>') +
        (demo ? '' : items.map(p => '<h3>' + e(p.name) + ' · ' + ppl(p) + '</h3>' + summary(p)).join('')) +
        feed(items, more ? total : 10, false, demo ? undefined : false) +
        (!more && total > 10 ? button('Show more', 'more') : '') +
        '</div>' + builders() + '</div>';
    } else if (!current) page = '<h1>Project unavailable</h1>' + nav('explore', 'Explore projects', {}, 'primary');
    else if (view === 'invite') page = inviteView(current);
    else if (view === 'release' && demo) page = release(current);
    else page = about(current);
    let back = !['explore', 'activity', 'mine'].includes(view)
      ? nav('explore', icon('arrow-left') + 'All projects', {}, 'plain back')
      : '';
    if (current && ['invite', 'release', 'setup'].includes(view))
      back = projectLink(current, icon('arrow-left') + 'View project', 'plain back');
    if (view === 'setup' && get('back')) {
      const origin = Object.fromEntries(new URLSearchParams(get('back')));
      back = nav(origin.view || 'explore', icon('arrow-left') + 'Back', origin, 'plain back');
    }
    const top = root.getBoundingClientRect().y;
    const held = sameControl(root.querySelector(':focus'));
    root.innerHTML =
      header() +
      '<main class="wrap">' +
      back +
      page +
      '</main><footer class="wrap">' +
      (demo
        ? '<span>Interactive demo. Simulated projects and credits.</span><a href="./?view=explore">Join a real project</a>' + button('Reset demo', 'reset', 'plain')
        : '<a href="?board=1">All board tools</a><a href="?board=1#community-list">Community projects</a><a href="?board=1#start">Setup help</a><a href="https://github.com/serg1210/swarm">GitHub</a><a href="./demo.html">Try the demo</a>') +
      '</footer><div id="notice" role="status">' +
      toast +
      '</div>';
    // The same control keeps the keyboard focus. One that now means another task does not.
    if (held) {
      const same = Array.from(root.querySelectorAll('button,a[href],select')).find((x) => sameControl(x) === held);
      const next = same || root.querySelector('main h1');
      if (next && !same) next.tabIndex = -1;
      next?.focus({ preventScroll: true });
    }
    // A shorter page can pull the scroll position up.
    if (!demo) watchOffers(root.getBoundingClientRect().y !== top);
  }
  // Contributing joins the project: it appears in My projects from the first click.
  // handed is false when nothing was opened yet: a phone, or an AI without an app link.
  function remember(p, handed = true) {
    const agent = view === 'setup' && Object.hasOwn(providers, get('agent')) ? get('agent') : state.agent;
    if (!state.followed.includes(p.id)) state.followed = [...state.followed, p.id];
    pinView();
    const ref = p.previewTask?.ref || p.ref, title = p.previewTask?.title || p.task;
    state.sent = { ...state.sent, [p.id]: { ref, title, agent, handed, at: new Date().toISOString() } };
    save();
  }
  function start(p, b) {
    if (state.runs[p.id] && (demo || !state.runs[p.id].finished)) return to('mine', { id: p.id });
    if (!demo) {
      const next = network.find((a) => a.id === p.id);
      // Start only the task named beside this button, and only after the visitor had time to read it.
      if (state.connected && (next?.ref !== b.dataset.ref || next?.task !== p.task || !(Date.now() - offers[p.id]?.since >= 1000))) {
        render();
        root.querySelector(`[data-act=join][data-id="${CSS.escape(p.id)}"]`)?.focus({ preventScroll: true });
        return flash(
          next?.ref
            ? 'The page just changed. Nothing started. Check the task, then click again.'
            : 'Task availability changed. Nothing started.'
        );
      }
      return api.start(p, state.agent);
    }
    if (!state.connected) return to('setup', { id: p.id });
    if (creditUse(state) + creditCost(state) > 100 - Number(state.limit)) {
      to('setup', { id: p.id });
      return flash('This would use your reserve. Choose a smaller contribution.');
    }
    if (p.custom && !state.created.includes(p.id)) state.created.unshift(p.id);
    state.runs[p.id] = {
      frequency: state.frequency,
      limit: state.limit,
      active: true,
      agent: state.agent,
      at: Date.now(),
      spent: 0
    };
    save();
    to('mine', { id: p.id });
    const selected = root.querySelector('.row.selected');
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' });
      selected.querySelector('.cols').focus({ preventScroll: true });
    }
  }
  root.addEventListener('click', async (ev) => {
    const app = ev.target.closest('a[data-open]');
    // Let the original link open the desktop app during the click. Stay on the gallery.
    if (app) {
      const p = items.find((a) => a.id === app.dataset.id);
      if (p && app.dataset.join !== undefined) {
        remember(p);
        flash('Send the prompt in ' + providers[state.agent] + (p.eligible ? ' to start.' : ' to check availability.'), p.prompt(state.agent));
      }
      return;
    }
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset,
      p = items.find((a) => a.id === d.id) || current;
    if (d.go) {
      const target = JSON.parse(d.params);
      if (d.go === 'setup' && !target.id) {
        if (view === 'setup') return;
        target.back = query.toString() || new URLSearchParams({ view }).toString();
      }
      return to(d.go, target);
    }
    if (d.send) {
      const page = { title: 'Swarm', text: 'Contribute to ' + (p?.name || 'Swarm'), url: d.send };
      try {
        if (navigator.share) return await navigator.share(page);
        await navigator.clipboard.writeText(d.send);
        flash('Link copied. Open it on your computer.');
      } catch (error) {
        if (error?.name !== 'AbortError') window.prompt('Copy this link', d.send);
      }
      return;
    }
    if (d.copy) {
      if (p && d.join !== undefined) remember(p, false);
      try {
        await navigator.clipboard.writeText(d.copy);
        flash(d.feedback || 'Invitation link copied');
        api.copied?.(current, b);
      } catch {
        window.prompt(d.feedback ? 'Copy this text' : 'Copy this link', d.copy);
        api.copied?.(current, b);
      }
      return;
    }
    for (const k of ['tab', 'layout', 'category', 'agent'])
      if (d[k] !== undefined) {
        if (k === 'agent' && !demo && !state.connected && Object.hasOwn(providers, d[k])) {
          state.agent = d[k];
          save();
        }
        more = false;
        return update({ [k]: d[k] });
      }
    if (d.act === 'bring') {
      return api.create({ repo: d.id, goal: '' });
    }
    if (d.act === 'join' && p) {
      if (!demo && !api.desktop && (!state.connected || !p.eligible)) {
        remember(p, false);
        return to('setup', { id: p.id, ref: p.previewTask?.ref || p.ref, agent: state.agent });
      }
      return start(p, b);
    }
    if (d.act === 'retry' && !demo) {
      b.textContent = 'Retrying…';
      b.disabled = true;
      return api.refresh();
    }
    if (d.act === 'forget') {
      undone = [...undone, ...savedProjects(state.brought).filter((x) => x.repo === d.id)];
      state.brought = savedProjects(state.brought).filter((x) => x.repo !== d.id);
      save();
      render();
      return root.querySelector('[data-act=undo]')?.focus({ preventScroll: true });
    }
    if (d.act === 'undo' && undone.length) {
      state.brought = savedProjects([...undone, ...savedProjects(state.brought)]);
      undone = [];
      save();
      return render();
    }
    if (d.act === 'watch' && !demo && p) {
      pinView();
      const wasFollowing = state.followed.includes(p.id);
      state.followed = wasFollowing ? state.followed.filter((id) => id !== p.id) : [...state.followed, p.id];
      save();
      render();
      flash(wasFollowing ? 'Unfollowed ' + p.name : 'Following ' + p.name + ' in My projects');
      return;
    }
    if (d.act === 'follow' && demo) {
      const r = state.runs[p.id];
      r.following = !r.following;
      save();
      render();
      return;
    }
    if (d.act === 'cancel' && demo) {
      state.runs[p.id].released = true;
      save();
      render();
      flash('4 credits returned to your demo budget');
      return;
    }
    if (d.act === 'finish' && demo && state.runs[p.id]?.active) {
      Object.assign(state.runs[p.id], { active: false, finished: true });
      save();
      to('release', { id: p.id });
      return;
    }
    if (d.act === 'toggle' && demo) {
      let r = state.runs[p.id];
      r.spent = elapsed(r);
      r.active = !r.active;
      r.at = Date.now();
      save();
      render();
      root.querySelector('.row.selected .cols')?.focus({ preventScroll: true });
      return;
    }
    if (d.act === 'select') return update({ id: get('id') === p.id ? '' : p.id });
    if (d.act === 'more') {
      const lists = '.feat, .board .event, .gallery article';
      const shown = root.querySelectorAll(lists).length;
      more = true;
      render();
      // Continue reading from the first new item.
      const added = root.querySelectorAll(lists)[shown];
      if (added && !added.matches('button,a')) added.tabIndex = -1;
      return added?.focus({ preventScroll: true });
    }
    if (d.act === 'reset' && demo) {
      b.dataset.act = 'confirm';
      b.textContent = 'Clear all demo projects?';
      return;
    }
    if (d.act === 'confirm' && demo) {
      toast = '';
      state = { runs: {}, created: [], agent: 'codex', limit: '20', frequency: 'Once' };
      save();
      return to('explore');
    }
    if (d.act && demo) play(root, b, d.act);
  });
  root.addEventListener('input', (ev) => {
    const b = ev.target;
    if (b.id === 'find') {
      const pos = b.selectionStart;
      update({ q: b.value, id: '' }, true);
      const n = root.querySelector('#find');
      n.focus();
      n.setSelectionRange(pos, pos);
    }
    if (b.name === 'repo') bring = b.value;
    if (b.id === 'extra') {
      let n = Number(b.value);
      root.querySelector('#scenario').textContent = fmt(n) + ' more could finish ' + acceleration(current, n);
      query.set('extra', n);
      history.replaceState({}, '', addressFor(query));
    }
    if (b.form?.id === 'setup') {
      choices = Object.fromEntries(new FormData(b.form));
      root.querySelector('#cost').textContent = creditLabel(choices.freq, choices.limit);
    }
    if (b.form?.id === 'create') {
      const f = Object.fromEntries(new FormData(b.form));
      root.querySelector('#previewName').textContent =
        f.name || repository(f.repo || '')?.split('/')[1] || 'Your project';
      root.querySelector('#previewText').textContent = f.goal;
    }
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.id === 'sort') update({ sort: ev.target.value });
  });
  root.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    if (!demo && f.repo !== undefined) {
      // An owner alone lists their repositories to choose from.
      const owner = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?@?([a-z\d](?:-?[a-z\d]){0,38})\/?$/i.exec(f.repo.trim());
      const repo = repository(f.repo) || (owner && 'github.com/' + owner[1]);
      if (repo) return api.create({ repo, goal: [f.v, f.goal].map((x) => x?.trim()).filter(Boolean).join(' ') });
      const input = ev.target.querySelector('[name=repo]');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      ev.target.querySelector('#error').textContent = f.repo.trim() ? 'Enter a public GitHub link, like github.com/owner/project.' : 'Paste a GitHub link first.';
      return;
    }
    if (ev.target.id === 'create') {
      const repo = f.repo ? repository(f.repo) : '';
      const p = draft({ ...f, name: f.name?.trim() || repo?.split('/')[1], repo });
      if (!p) {
        root.querySelector('#error').textContent =
          f.repo && !repo
            ? 'Enter a public GitHub link or owner/name.'
            : 'Use a version like 0.4 and fill in the project details.';
        return;
      }
      if (!demo) return api.create(p);
      state.created = [p.id, ...state.created.filter((k) => k !== p.id)];
      save();
      to('project', { id: p.id });
      flash('Project created. Invite people to join.');
    }
    if (ev.target.id === 'setup' && demo) {
      state.frequency = f.freq;
      state.limit = f.limit;
      state.agent = Object.hasOwn(providers, get('agent')) ? get('agent') : state.agent;
      state.connected = true;
      save();
      if (current) return start(current);
      const back = Object.fromEntries(new URLSearchParams(get('back')));
      to(back.view || 'explore', back, true);
      flash('Contribution settings saved');
    }
  });
  if (!demo)
    window.addEventListener('storage', (event) => {
      if (event.key !== key) return;
      const saved = read(key, {});
      state.runs = saved.runs || {};
      state.followed = Array.isArray(saved.followed) ? saved.followed : [];
      state.sent = saved.sent || {};
      state.brought = saved.brought;
      if (!['create', 'setup'].includes(view)) render();
    });
  window.addEventListener('popstate', () => {
    query = params();
    more = false;
    choices = {};
    offers = {};
    undone = [];
    toast = '';
    render();
    focusHeading();
  });
  if (demo)
    setInterval(() => {
      if (document.hidden) return;
      root.querySelectorAll('[data-peer]').forEach((el) => {
        const [art, peer] = el.dataset.peer.split(',').map(Number),
          value = peerText(art, peer);
        if (el.textContent !== value) el.textContent = value;
      });
      const r = state.runs[current?.id];
      if (r?.active)
        root
          .querySelectorAll('[data-step]')
          .forEach((el) => el.classList.toggle('done', +el.dataset.step <= stage(r)));
    }, 1000);
  render();
  function refreshAges() {
    const signals = new Map();
    for (const p of items) for (const a of p.live || []) if (a.active) signals.set(signalId(p, a), a.at);
    for (const el of root.querySelectorAll('time[datetime]')) {
      const at = signals.get(el.dataset.signal) || el.dateTime;
      if (at !== el.dateTime) {
        el.dateTime = at;
        el.title = new Date(at).toLocaleString();
      }
      const age = ago(at);
      if (el.textContent !== age) el.textContent = age;
    }
  }
  let lastSnapshot;
  // Walk through the real updates on hand, one at a time. Nothing here is made up to look busy.
  setInterval(() => {
    if (!demo && !document.hidden) refreshAges();
    const el = root.querySelector('#beat');
    if (!el || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || el.matches(':hover')) return;
    const lines = beats();
    if (lines.length < 2) return;
    beat = (beat + 1) % lines.length;
    el.innerHTML = beatLine(lines[beat]);
    el.animate?.([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }, 5000);
  // These move or reveal buttons without a new draw.
  if (!demo) {
    new ResizeObserver(() => watchOffers()).observe(root);
    document.fonts.addEventListener('loadingdone', watchOffers);
    document.addEventListener('visibilitychange', watchOffers);
  }
  return {
    update(data, totals) {
      network = data;
      if (totals) facts = totals;
      const wasLoading = loading;
      loading = false;
      if (
        (wasLoading && view !== 'create') ||
        (!['create', 'invite'].includes(view) && !root.querySelector('#find:focus, #bring-repo:focus'))
      ) {
        // Heartbeats may reorder sessions. Only a change to visible work needs a new draw.
        const snapshot = !demo && JSON.stringify([data.map(p => ({
          ...p,
          sentTask: state.sent?.[p.id] && p.taskState?.(state.sent[p.id].ref),
          syncedAt: p.count == null ? p.syncedAt : null,
          live: p.live?.filter(a => a.active).map(a => ({ ...a, at: undefined }))
            .sort((a, b) => signalId(p, a).localeCompare(signalId(p, b))),
          history: p.live?.filter(a => !a.active)
        })), facts, state, query.toString()]);
        if (!demo && snapshot === lastSnapshot) {
          items = data;
          current = items.find(p => p.id === get('id'));
          refreshAges();
          return;
        }
        lastSnapshot = snapshot;
        const focus = root.querySelector(':focus');
        const controls = 'button,select,a[href]';
        const index = focus ? Array.from(root.querySelectorAll(controls)).indexOf(focus) : -1;
        render();
        const next = index >= 0 && root.querySelectorAll(controls)[index];
        if (next && next.textContent === focus.textContent && next.dataset.id === focus.dataset.id)
          next.focus({ preventScroll: true });
      }
    },
    to,
    flash,
    state,
    save,
    render
  };
}
