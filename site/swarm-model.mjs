import { validRepo } from './target-command.mjs';
export const providers = { codex: 'Codex', claude: 'Claude', opencode: 'OpenCode' };
// These keys are public registry identities. Each has a static link card under join/.
export const shareCards = {
  'serg1210/swarm#core': {
    slug: 'core', title: 'Swarm core', art: 'build', color: '#dcefc9',
    caption: 'A way for anyone with an AI assistant to contribute to open source.',
    story: 'My AI takes one task. Yours can take the next. Together we can ship software none of us could build alone.'
  },
  'serg1210/swarm#gtm': {
    slug: 'guide', title: 'Swarm launch guide', art: 'guide', color: '#e8e0f8',
    caption: 'A guide to turning a stranger’s first visit into their first contribution.',
    story: 'We’re writing the guide we wish we’d had when we made our first open-source contribution.'
  },
  'serg1210/swarm-e2e-demo#demo': {
    slug: 'practice', title: 'Swarm practice project', art: 'sample', color: '#fbe6d6',
    caption: 'A place to try your first open-source change with an AI partner.',
    story: 'We’re giving new builders a place to try a small change, test it and open their first pull request.'
  },
  'excalidraw/excalidraw': {
    slug: 'drawing', title: 'Excalidraw', art: 'drawing', color: '#e4e9ff', repositoryId: 231283452,
    caption: 'An open-source whiteboard for sketching ideas together.',
    story: 'We’re building a whiteboard where a rough sketch can become a shared plan.'
  }
};

export function shareAddress(site, key, fallback, version) {
  const card = Object.hasOwn(shareCards, key) && shareCards[key];
  if (!card) return fallback;
  return site + 'join/' + card.slug + '.html' + (version ? '?' + new URLSearchParams({ version }) : '');
}

export function xInvite({ id, name, goal }, url) {
  const card = Object.hasOwn(shareCards, id) && shareCards[id];
  const short = (value, limit) => {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    const chars = Array.from(text);
    return chars.length <= limit ? text : chars.slice(0, limit - 1).join('').trimEnd() + '…';
  };
  const project = short(name, 42);
  const article = card && ['guide', 'practice'].includes(card.slug) ? 'the ' : '';
  const lead = 'I am building ' + article + project + ' with people I’ve never met.';
  // A non-Latin character can count twice. Leave room for the invitation URL.
  const detail = card?.story || short(goal, 50) || 'We’re starting with one task each and building something bigger together.';
  const text = lead + '\n\n' + detail + '\n\nBuild it with me ↓';
  return 'https://x.com/intent/tweet?' + new URLSearchParams({ text, url });
}

export const samples = [
  [
    'Afterhours',
    '0.4',
    'Race with 7 friends across the city',
    'Games',
    10000,
    18,
    82,
    ['Invite friends to a private race', 'Drive the new waterfront circuit', 'See live standings as you race'],
    ['Testing all eight starting positions', 'Checking lap times', 'Testing a photo finish'],
    'Time trials',
    'Race a lap against the clock'
  ],
  [
    'Little Wilds',
    '0.8',
    'Build a village with friends',
    'Games',
    2486,
    36,
    68,
    ['Share building supplies', 'Invite friends to your island', 'Grow a community garden'],
    ['Checking shared storage', 'Testing the garden', 'Building a cabin together'],
    'Island builder',
    'Place houses on your island'
  ],
  [
    'Looproom',
    '1.2',
    'Record and remix live drums',
    'Music',
    904,
    6,
    94,
    ['Record a kit in the browser', 'Loop up to eight bars', 'Export a mix to your phone'],
    ['Testing drum recording', 'Checking loop timing', 'Mixing tracks'],
    'Drum pads',
    'Play a rhythm with the pads'
  ],
  [
    'Ridgeline',
    '2.1',
    'Plan hikes with offline maps',
    'Maps',
    378,
    100,
    46,
    ['Download a region', 'Save a trail without reception', 'Share a route with your group'],
    ['Checking the new trail map', 'Testing offline directions', 'Comparing trail distances'],
    'Route planner',
    'Choose a trail to compare routes'
  ]
].map(([name, v, goal, category, count, hours, pct, benefits, work, current, tryIt], art) => ({
  id: name.toLowerCase().replace(' ', ''),
  name,
  v,
  goal,
  category,
  count,
  hours,
  pct,
  benefits,
  work,
  current,
  tryIt,
  art,
  sim: true
}));
export function repository(input) {
  const text = input.trim().replace(/^(?:ssh:\/\/)?git@github\.com[:/]/i, 'github.com/');
  // A link copied from any page of a repository still names that repository.
  const link = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s?#]+\/[^/\s?#]+)/i.exec(text);
  const repo = (link ? link[1] : text.replace(/\/$/, '')).replace(/\.git$/i, '');
  return validRepo(repo) ? repo : null;
}
export const escapeHTML = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]
  );
export function draft({ name, v, goal, repo = '' }) {
  if (
    typeof name !== 'string' ||
    typeof goal !== 'string' ||
    !name.trim() ||
    name.length > 100 ||
    !goal.trim() ||
    goal.length > 160 ||
    !/^\d{1,4}(\.\d{1,4}){1,2}$/.test(v) ||
    typeof repo !== 'string' ||
    (repo && !validRepo(repo))
  )
    return null;
  const key = encodeURIComponent(JSON.stringify([name.trim(), v, goal.trim(), repo]));
  return {
    id: 'draft:' + key,
    name: name.trim(),
    v,
    goal: goal.trim(),
    repo,
    category: 'Community',
    count: 0,
    hours: null,
    pct: 0,
    work: ['Preparing the first change', 'Checking the result', 'Submitting for review'],
    benefits: [goal.trim()],
    sim: true,
    custom: true
  };
}
export function unpack(id) {
  try {
    if (!id?.startsWith('draft:') || id.length > 4500) return null;
    const [name, v, goal, repo] = JSON.parse(decodeURIComponent(id.slice(6)));
    const item = draft({ name, v, goal, repo });
    return item?.id === id ? item : null;
  } catch {
    return null;
  }
}
export function forecastScenario(p, extra) {
  // Illustrative only. Keep sequential release review time fixed.
  if (!p.sim || !p.count || !p.hours || !Number.isFinite(extra) || extra < 0) return null;
  return Math.round((60 * p.hours * 0.75 * extra) / (p.count + extra));
}
export function elapsed(run, now = Date.now()) {
  return Math.max(0, (run?.spent || 0) + (run?.active ? now - run.at : 0));
}
export function filterProjects(all, q, filter, sort) {
  const a = all.filter(
    (p) =>
      (!filter || p.category === filter) &&
      [p.name, p.registryName, p.goal, p.category, p.repo, p.v, ...p.benefits]
        .join(' ')
        .toLowerCase()
        .includes(q?.trim().toLowerCase() || '')
  );
  if (sort === 'soon') a.sort((a, b) => (a.hours ?? Infinity) - (b.hours ?? Infinity));
  if (sort === 'people') a.sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
  if (sort === 'progress') a.sort((a, b) => b.pct - a.pct);
  return a;
}

export function acceleration(p, n) {
  const saved = forecastScenario(p, n);
  if (!saved) return 'Less than a minute sooner';
  const h = Math.floor(saved / 60),
    m = saved % 60;
  return [h ? h + ' hr' : '', m ? m + ' min' : '', 'sooner'].filter(Boolean).join(' ');
}

// Projects a visitor brought in and the last status seen for each. Kept in this browser only.
const stages = ['draft', 'sent', 'pending', 'closed', 'community'];
export function savedProjects(value) {
  return (Array.isArray(value) ? value : [])
    .filter((x) => x && repository(x.repo) === x.repo && Number.isSafeInteger(x.id) && x.id > 0 && stages.includes(x.state))
    .slice(0, 12);
}
