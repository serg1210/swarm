// The Pages build and the anonymous browser fallback use exactly the same public data.
// Never cache a whole GitHub response. Rebuild links from numeric IDs on every read.
const repo = 'serg1210/swarm';
const id = n => Number.isSafeInteger(n) && n > 0;
const timestamp = s => typeof s === 'string' && Number.isFinite(Date.parse(s));
const login = row => ({ login: String(row?.user?.login || '').slice(0, 80) });
const pick = (s, regex) => regex.exec(s)?.[0] || '';

function comment(c, scope) {
  const issue = 'https://api.github.com/repos/' + scope + '/issues/';
  const web = 'https://github.com/' + scope;
  if (!id(c?.id) || !timestamp(c.updated_at) || !timestamp(c.created_at) || typeof c.issue_url !== 'string') return;
  const n = Number(c.issue_url.slice(issue.length));
  // GitHub preserves owner and repository case, while the registry lowercases both.
  if (!id(n) || c.issue_url.toLowerCase() !== issue.toLowerCase() + n) return;
  const text = String(c.body || '').trim();
  // Ignore arbitrary discussion, review notes and stopped sessions. This is a full
  // replacement on each successful read, so a stop or deletion removes the old row.
  let body;
  if (scope === repo && n === 120) {
    // A host may add its own lines after an empty line. Keep the signal line and nothing else.
    body = pick(text.replaceAll('\r\n', '\n'), /^Swarm active (core|gtm) (codex|claude|hermes|opencode|other) (coding|testing|reviewing)(?: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z)?(?=\n\n|$)/);
    if (!body) return;
  } else if (text.includes('<!-- swarm:review -->')) {
    body = '<!-- swarm:review --> ' + pick(text, /Swarm review: \w+\*\* by worker `[0-9a-f]+` using `[^`\n]{1,100}`(?: \/ `[^`\n]{1,100}`)?/);
  } else {
    body = pick(text, /<!-- swarm:(claim|release|progress) [A-Za-z0-9+/=_-]+ -->/);
    if (!body) return;
    body += ' ' + pick(text, /lapses after \d+ minutes/);
  }
  return { id: c.id, issue_url: issue + n, html_url: web + '/issues/' + n + '#issuecomment-' + c.id,
    created_at: c.created_at, updated_at: c.updated_at, user: login(c), body: body.trim() };
}

// Open PRs can omit either measurement. Only an explicit zero is a zero.
export function submissionDetails(body, trusted) {
  const lines = Number(/(\d+) line\(s\) changed/.exec(body)?.[1]);
  const cost = Number(/API-equivalent cost \$(\d+(?:\.\d+)?)/.exec(body)?.[1]);
  const parts = [];
  if (Number.isSafeInteger(lines)) parts.push(`${lines} line${lines === 1 ? '' : 's'}`);
  if (trusted && Number.isFinite(cost)) parts.push('$' + Math.min(cost, 3).toFixed(2));
  return parts.join(', ');
}

function pull(p, scope) {
  const web = 'https://github.com/' + scope;
  if (!id(p?.number) || !timestamp(p.created_at) || !['open', 'closed'].includes(p.state)) throw Error('Invalid PR');
  // A fork's head may be anywhere, but the PR must target the selected repository.
  const destination = p.base?.repo?.full_name;
  if (destination !== undefined && (typeof destination !== 'string' || destination.toLowerCase() !== scope.toLowerCase())) throw Error('Unexpected PR destination');
  const head = { ref: String(p.head?.ref || '') };
  const body = pick(p.body, /API-equivalent cost \$\d+(\.\d+)?/) + ' ' + pick(p.body, /\d+ line\(s\) changed/);
  return { number: p.number, state: p.state, base: { ref: String(p.base?.ref || '') }, head, body, user: login(p), title: String(p.title || '').slice(0, 256),
    created_at: p.created_at, updated_at: p.updated_at, closed_at: p.closed_at || null, merged_at: p.merged_at || null,
    draft: p.draft === true, author_association: p.author_association, html_url: web + '/pull/' + p.number };
}

// For conditional GitHub reads keep only public fields. A page of 100 unrelated
// comments must still trigger the next page and retain its oldest update time.
export function pageForReuse(kind, rows, scope = repo) {
  if (!Array.isArray(rows)) throw Error('Incomplete activity');
  return rows.map(row => kind === 'pulls' ? pull(row, scope) : comment(row, scope) || { updated_at: row?.updated_at });
}

export function projectRows(kind, rows, scope = repo) {
  if (!Array.isArray(rows)) throw Error('Incomplete activity');
  const unique = new Map();
  for (const row of rows) {
    const item = kind === 'pulls' ? pull(row, scope) : comment(row, scope);
    if (!item) continue;
    const key = item.number || item.id;
    if (!unique.has(key)) unique.set(key, item);
  }
  return [...unique.values()];
}

// Never silently truncate live claims, check-ins, or open PRs at GitHub's page boundary.
export async function readActivity(kind, get, now = Date.now(), scope = repo) {
  const path = kind === 'pulls' ? '/pulls?state=all&' : '/issues/comments?';
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const openOnly = kind === 'pulls' && page > 1;
    const route = openOnly ? '/pulls?state=open&' : path;
    const url = route + 'sort=updated&direction=desc&per_page=100&page=' + (openOnly ? page - 1 : page);
    const batch = await get(url);
    if (!Array.isArray(batch)) throw Error('Incomplete activity');
    rows.push(...batch);
    if (batch.length < 100 || (kind === 'comments' && Date.parse(batch.at(-1).updated_at) < now - 240 * 60000)) {
      // An open PR can have been updated long before the latest hundred changes.
      if (openOnly) {
        const open = rows.slice(100);
        return projectRows(kind, [...open, ...rows.slice(0, 100).filter(p => p.state === 'closed')], scope);
      }
      return projectRows(kind, rows, scope);
    }
  }
  throw Error('Incomplete activity, too many pages');
}

export const feeds = ['comments', 'pulls'];
export const interval = { comments: 90_000, pulls: 180_000 };
export const freshFor = { comments: 120_000, pulls: 210_000 };

// Sources may race. Each timestamp belongs to the successful read, never to a
// re-render, a failed retry, a cache hit or the time a Pages deploy finished.
export function accept(state, data, now = Date.now(), scope = repo) {
  let changed = false;
  for (const kind of feeds) {
    const sample = data?.[kind];
    const previous = state[kind];
    if (!Number.isSafeInteger(sample?.at) || sample.at < (previous?.at || 0) ||
        sample.at > now || now - sample.at >= 86400000) continue;
    if (previous?.at === sample.at) {
      // Another open tab may have failed to refresh this exact sample. Keep the
      // original timestamp and rows, and require a newer read to lift the failure.
      if (sample.failed === true && !previous.failed && Array.isArray(sample.rows)) {
        previous.failed = true;
        changed = true;
      }
      if (previous.failed || sample.source !== 'pages' || previous.source === 'pages') continue;
    }
    try {
      state[kind] = { at: sample.at, rows: projectRows(kind, sample.rows, scope), ...(sample.source ? { source: sample.source } : {}) };
      if (sample.failed === true) state[kind].failed = true;
      changed = true;
    } catch { /* A broken source cannot erase another source's good data. */ }
  }
  return changed;
}

export function freshness(state, now = Date.now()) {
  const fresh = kind => Boolean(state[kind] && now >= state[kind].at && now - state[kind].at < freshFor[kind] && !state[kind].failed);
  const signals = fresh('comments'), prs = fresh('pulls');
  const times = feeds.filter(k => state[k]).map(k => state[k].at);
  return { signals, prs, live: signals && prs, syncedAt: times.length ? Math.min(...times) : 0 };
}

export function openPulls(pulls) {
  return (pulls || []).filter(p => p.state === 'open' && !p.closed_at && !p.merged_at)
    .sort((a, b) => b.number - a.number);
}

export function retryAt(headers, status, now = Date.now()) {
  const remaining = headers.get('x-ratelimit-remaining');
  const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
  const raw = headers.get('retry-after');
  const retry = Number.isFinite(Number(raw)) ? now + Number(raw) * 1000 : Date.parse(raw);
  const blocked = status === 403 || status === 429;
  const until = (remaining === '0' || blocked) && reset > now ? reset + 1000 : 0;
  return Math.max(until, blocked ? (retry > now ? retry : until || now + 60000) : 0);
}
