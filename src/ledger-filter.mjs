/**
 * Date-range filter over ledger receipts, by their `ts` field.
 * `since` is inclusive, `until` exclusive. A bound may be a Date, an ISO timestamp, or a
 * plain date such as `2026-11-10`, which means the start of that day in UTC.
 */

function toTime(value, name) {
  let t = NaN;
  if (value instanceof Date) t = value.getTime();
  // Date.parse is lenient with free text ("1", "May 5"), so insist on an ISO date prefix.
  else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) t = Date.parse(value);
  if (Number.isNaN(t)) throw new RangeError(`Invalid ${name} date: ${value}`);
  return t;
}

export function filterReceipts(receipts, { since, until } = {}) {
  const from = since == null ? null : toTime(since, 'since');
  const to = until == null ? null : toTime(until, 'until');
  if (from === null && to === null) return [...receipts];
  return receipts.filter((r) => {
    const t = typeof r?.ts === 'string' ? Date.parse(r.ts) : NaN;
    if (Number.isNaN(t)) return false;
    return (from === null || t >= from) && (to === null || t < to);
  });
}
