// The hall of fame: the people whose quota built the most, with the credit they earned. One
// volunteer often runs several workers (a laptop and a cloud session), so workers are grouped by
// GitHub handle into people. Workers without a handle sign as `anon`, which names nobody, so each
// of them stays its own entry.

// A GitHub login: letters, digits and single dashes, 1 to 39 characters, no dash at either end.
const LOGIN = /^(?=.{1,39}$)[A-Za-z0-9](?:-?[A-Za-z0-9])*$/;

/** The handle of a worker without one (src/identity.mjs), not the GitHub account of that name. */
const isAnon = (handle) => String(handle).toLowerCase() === 'anon';

/** Badges in the order they are shown, each with the test that earns it. */
const BADGES = [
  ['top-contributor', (p) => p.rank === 1],
  ['regular', (p) => p.tasks >= 3],
  ['heavy-lifter', (p) => p.linesChanged >= 500],
  ['active-this-week', (p, weekAgo) => Date.parse(p.last) > weekAgo],
  ['multi-project', (p) => p.projects.length >= 2],
];

/** Ranked people from a leaderboard() board, at most `limit` of them. */
export function hallOfFame(board, { now = new Date(), limit = 12 } = {}) {
  const people = new Map();
  for (const w of board.workers || []) {
    const key = isAnon(w.handle) ? w : String(w.handle).toLowerCase();
    const p = people.get(key) || { handle: w.handle, ids: [], tasks: 0, costUsd: 0, linesChanged: 0, last: w.last };
    p.ids.push(w.id);
    p.tasks += w.tasks || 0;
    p.costUsd += w.costUsd || 0;
    p.linesChanged += w.linesChanged || 0;
    if (String(w.last) > String(p.last)) p.last = w.last;
    people.set(key, p);
  }
  const projectsOf = (ids) =>
    Object.keys(board.byProject || {})
      .filter((id) => (board.byProject[id].workers || []).some((w) => ids.includes(w.id)))
      .sort();
  const weekAgo = new Date(now).getTime() - 7 * 86_400_000;
  return [...people.values()]
    .map((p) => ({ ...p, costUsd: Math.round(p.costUsd * 100) / 100, projects: projectsOf(p.ids) }))
    .sort((a, b) => b.tasks - a.tasks || b.costUsd - a.costUsd || String(a.handle).localeCompare(String(b.handle), 'en', { sensitivity: 'base' }))
    .slice(0, limit)
    .map((p, i) => {
      const ok = LOGIN.test(String(p.handle)) && !isAnon(p.handle);
      const entry = { rank: i + 1, ...p, profile: ok ? `https://github.com/${p.handle}` : null, avatar: ok ? `https://github.com/${p.handle}.png?size=96` : null };
      entry.badges = BADGES.filter(([, earned]) => earned(entry, weekAgo)).map(([name]) => name);
      return entry;
    });
}
