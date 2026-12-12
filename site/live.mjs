// What each working agent is on right now, read from the signed progress comments workers keep
// editing on their task issues. Plain JavaScript with no imports, so the page and Node's tests
// load the same file.
//
// Anyone can post a comment, so an update counts only when its signer holds a live claim on
// that task. The page cannot check signatures; the claim's key is the check it can make.

const FRESH_MS = 15 * 60000;
const FINAL_MS = 60 * 60000;
const FINAL = new Set(['submitted', 'released', 'held']);
const MAX = 80;

const str = (v) => typeof v === 'string' && v.length > 0 && v.length < 200;
const num = (v) => (Number.isInteger(v) && v > 0 && v < 1000 ? v : null);

/** One line of at most 80 characters. */
const line = (s) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= MAX ? t : t.slice(0, MAX - 1) + '…';
};

/** The signed document inside `<!-- swarm:progress ... -->`, or null. */
function progressDoc(body) {
  const m = /<!-- swarm:progress ([A-Za-z0-9+/=]+) -->/.exec(String(body || ''));
  if (!m) return null;
  try {
    const bin = atob(m[1]);
    const doc = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    if (!doc || doc.kind !== 'progress' || !str(doc.task) || !str(doc.signer?.id) || typeof doc.status !== 'string' || !doc.status.trim()) return null;
    return doc;
  } catch {
    return null;
  }
}

/**
 * One entry per working agent, newest first:
 * { ref, who, key, phase, status, step, total, at, url }.
 * comments: GitHub issue comments. claims: the live claims, [{ ref, key }].
 */
export function liveFeed(comments, { now = Date.now(), claims = [] } = {}) {
  const held = new Set((claims || []).map((c) => `${c.ref}\n${c.key}`));
  const latest = new Map();
  for (const c of comments || []) {
    const doc = progressDoc(c?.body);
    if (!doc || !held.has(`${doc.task}\n${doc.signer.id}`)) continue;
    const at = Date.parse(c.updated_at || c.created_at);
    if (!Number.isFinite(at)) continue;
    const phase = str(doc.phase) ? doc.phase : '';
    const age = now - at;
    if (age > (FINAL.has(phase) ? FINAL_MS : FRESH_MS)) continue;
    const id = `${doc.task}\n${doc.signer.id}`;
    const prev = latest.get(id);
    if (prev && Date.parse(prev.at) >= at) continue;
    latest.set(id, {
      ref: doc.task,
      who: str(c.user?.login) ? c.user.login : '',
      key: doc.signer.id,
      phase,
      status: line(doc.status),
      step: num(doc.step),
      total: num(doc.total),
      at: new Date(at).toISOString(),
      url: str(c.html_url) ? c.html_url : '',
    });
  }
  return [...latest.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
