// A version's promise: the 85% forecast fixed when it opens. See docs/RELEASES.md, step 2.
// Pure functions: the promise is recomputed from protected and signed inputs, never stored.

const HOUR = 3_600_000;
const ms = (t) => new Date(t).getTime();
const hours = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** The promise as it stands when a version opens, or null when there is nothing to base it on. */
export function freezePromise({ id, openedAt, forecast, effortHours }) {
  const basis = hours(forecast?.conservative) ? 'forecast' : hours(effortHours) ? 'effort' : null;
  if (!basis) return null;
  const span = basis === 'forecast' ? forecast.conservative : effortHours;
  return { id, openedAt: new Date(openedAt).toISOString(), promiseAt: new Date(ms(openedAt) + span * HOUR).toISOString(), basis, moves: [] };
}

/** How far the promise lies after the ship time, or after the likely finish. Positive is early. */
export function promiseStatus({ promiseAt, likelyHours, shippedAt, now = new Date() }) {
  if (shippedAt) {
    const marginHours = (ms(promiseAt) - ms(shippedAt)) / HOUR;
    return { status: marginHours > 12 ? 'early' : marginHours < 0 ? 'late' : 'on-time', marginHours };
  }
  if (typeof likelyHours !== 'number' || !Number.isFinite(likelyHours)) return { status: 'unknown', marginHours: null };
  const marginHours = (ms(promiseAt) - ms(now)) / HOUR - likelyHours;
  return { status: marginHours > 12 ? 'ahead' : marginHours < 0 ? 'at-risk' : 'on-track', marginHours };
}

/** A new record with the promise moved; the move and its reason stay on the record. */
export function movePromise(record, { promiseAt, reason, at }) {
  if (typeof reason !== 'string' || !reason.trim()) throw new TypeError('A promise moves only with a reason.');
  return { ...record, promiseAt, moves: [...record.moves, { from: record.promiseAt, to: promiseAt, reason, at }] };
}

/** Shipped versions, and how many of them shipped no later than promised. */
export function promisesKept(records) {
  const shipped = records.filter((r) => r.shippedAt);
  return { kept: shipped.filter((r) => ms(r.shippedAt) <= ms(r.promiseAt)).length, shipped: shipped.length };
}
