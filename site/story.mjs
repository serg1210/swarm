// Words for the project page: what a visitor's quota would build, and who is building what right
// now. Plain JavaScript with no imports, so the page and Node's tests load the same file.

/** Lower-case the first letter, unless the first word is an acronym or has a digit (GTM, 4K, iOS). */
export function lowerFirst(text) {
  const s = String(text ?? '');
  if (!s) return '';
  const first = s.split(/\s+/)[0];
  if (/[A-Z0-9]/.test(first.slice(1))) return s;
  return s[0].toLowerCase() + s.slice(1);
}

const plain = (s) => String(s ?? '').replace(/`/g, '').trim();

/**
 * What a task makes better, quoted so it reads after any verb: its outcome when it has one
 * ("Cars grip at 200 km/h"), else its title ("Write the glossary").
 */
export function valueOf(task) {
  return `"${plain(task?.outcome) || plain(task?.title)}"`;
}

/** The button for a task: 'Work on "Cars grip at 200 km/h" →', cut at a word when long. */
export function ctaText(task) {
  if (!task) return 'Nothing open';
  let text = 'Work on ' + valueOf(task);
  if (text.length > 48) text = text.slice(0, text.slice(0, 49).lastIndexOf(' ')).replace(/[,:;]$/, '') + '…"';
  return text + ' →';
}

const STATES = ['working', 'finishing', 'shipped'];
const VERB = {
  working: ['is working on', 'are working on'],
  finishing: ['has an open PR for', 'have open PRs for'],
  shipped: ['shipped', 'shipped'],
};

/**
 * One line per group of tasks and state: "serg1210's agent is working on car physics together
 * with dani's agent". Tasks with the same feature are one group; others stand alone.
 * claims: live claims { ref, who }; pulls: { ref, who, merged, closed }; receipts: { task, handle, ts }.
 */
export function whoBuildsWhat({ tasks, claims = [], pulls = [], receipts = [], now = new Date() }) {
  const byRef = new Map(tasks.map((t) => [t.ref, t]));
  const groups = new Map();
  const add = (ref, who, state) => {
    const t = byRef.get(ref);
    if (!t || !who) return;
    const key = `${state}\u0000${t.feature ? `f:${t.feature}` : `t:${ref}`}`;
    const g = groups.get(key) || { state, what: t.feature || plain(t.outcome) || plain(t.title), words: t.feature ? lowerFirst(t.feature) : valueOf(t), people: [] };
    if (!g.people.includes(who)) g.people.push(who);
    groups.set(key, g);
  };
  for (const c of claims) add(c.ref, c.who, 'working');
  for (const p of pulls) if (!p.merged && !p.closed) add(p.ref, p.who, 'finishing');
  const weekAgo = new Date(now).getTime() - 7 * 86_400_000;
  for (const r of receipts) if (Date.parse(r.ts) > weekAgo) add(r.task, r.handle, 'shipped');

  return [...groups.values()]
    .sort((a, b) => STATES.indexOf(a.state) - STATES.indexOf(b.state) || b.people.length - a.people.length || a.what.localeCompare(b.what))
    .slice(0, 6)
    .map((g) => {
      const [one, many] = VERB[g.state];
      const what = g.words;
      const n = g.people;
      // An open PR and a historic receipt establish authorship, not a running agent.
      const text = g.state !== 'working'
        ? `${n.join(', ')} ${n.length === 1 ? one : many} ${what}`
        : n.length === 1
          ? `${n[0]}'s agent ${one} ${what}`
          : n.length === 2
            ? `${n[0]}'s agent ${one} ${what} together with ${n[1]}'s agent`
            : `${n.slice(0, -1).map((x) => `${x}'s`).join(', ')} and ${n[n.length - 1]}'s agents ${many} ${what}`;
      const { words, ...line } = g;
      return { ...line, text };
    });
}
