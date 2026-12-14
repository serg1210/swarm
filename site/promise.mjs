// Plain text shared by the project list and CLI. Dates use UTC in both.
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayText(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d))?$/.test(iso)) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime()) || new Date(iso.slice(0, 10)).toISOString().slice(0, 10) !== iso.slice(0, 10)) return null;
  return months[date.getUTCMonth()] + ' ' + date.getUTCDate();
}

export function marginText(hours) {
  if (!Number.isFinite(hours)) return null;
  if (Math.abs(hours) < 12) return 'on time';
  const days = Math.round(Math.abs(hours) / 24);
  return `${days} day${days === 1 ? '' : 's'} ${hours > 0 ? 'early' : 'late'}`;
}

export function promiseLine({ promiseAt, likelyAt, shippedAt } = {}) {
  const target = dayText(promiseAt);
  if (!target) return null;
  const margin = at => marginText((Date.parse(promiseAt) - Date.parse(at)) / 3_600_000);
  const shipped = dayText(shippedAt);
  if (shipped) return `Shipped ${shipped}, ${margin(shippedAt)}`;
  const likely = dayText(likelyAt);
  return `Promised ${target} · ` + (likely ? `likely ${likely} (${margin(likelyAt)})` : 'no pace yet');
}

export function keptText({ kept, shipped } = {}) {
  if (!Number.isSafeInteger(shipped) || shipped <= 0 || !Number.isSafeInteger(kept) || kept < 0 || kept > shipped) return null;
  return `promises kept: ${kept} of ${shipped}`;
}
