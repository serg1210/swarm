import { isoDate } from './promise.mjs';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Milliseconds for a Date, an ISO timestamp or a YYYY-MM-DD day (start of that day in UTC); NaN if invalid. */
function toTime(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== 'string' || !value.trim()) return NaN;
  const s = value.trim();
  if (DAY.test(s)) {
    const t = Date.parse(`${s}T00:00:00Z`);
    // Reject days that do not exist, such as 2026-02-30.
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? NaN : t;
  }
  return Date.parse(s);
}

function bound(value, name) {
  if (value === undefined || value === null) return undefined;
  // Only a day or an ISO timestamp: Date.parse reads "12/01" as 2001 and rolls 2026-02-30T… into March.
  const t = typeof value === 'string' && !isoDate(value.trim()) ? NaN : toTime(value);
  if (Number.isNaN(t)) throw new RangeError(`--${name} is not a valid date: ${String(value)}`);
  return t;
}

/**
 * The receipts whose `ts` falls in [since, until). Receipts without a parseable `ts` are left
 * out when either bound is set. The input is not modified and order is kept.
 */
export function filterReceipts(receipts, { since, until } = {}) {
  const from = bound(since, 'since');
  const to = bound(until, 'until');
  if (from === undefined && to === undefined) return [...receipts];
  return receipts.filter((r) => {
    const t = toTime(r?.ts);
    if (Number.isNaN(t)) return false;
    return (from === undefined || t >= from) && (to === undefined || t < to);
  });
}
