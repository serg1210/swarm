import { canonical, positiveId } from './proposal-repo.mjs';

export function proposalHistory(key, records, complete) {
  if (!canonical(key?.repo) || !positiveId(key.id) || !Array.isArray(records)) {
    return { state: 'unknown', record: null };
  }
  const seen = new Set();
  let pending, closed;
  for (const row of records) {
    if (row?.repo !== key.repo || row.id !== key.id || !positiveId(row.number) || seen.has(row.number)) continue;
    seen.add(row.number);
    if (row.state === 'open' && (!pending || row.number < pending.number)) pending = row;
    if (row.state === 'closed' && (!closed || row.number > closed.number)) closed = row;
  }
  if (pending) return { state: 'pending', record: pending };
  // An unread page could still contain a newer open proposal.
  if (complete !== true) return { state: 'unknown', record: null };
  if (closed) return { state: 'closed', record: closed };
  return { state: 'missing', record: null };
}
