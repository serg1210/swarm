export function canPoll(policy) {
  // limit: reads an hour. A start the visitor is waiting on may use up to 24; GitHub allows 60 per IP,
  // so three starts behind one address within ten minutes can still reach it.
  const { now, requests, until, hidden, fresh, limit = 12 } = policy || {};
  return Number.isSafeInteger(now) && now >= 0 && Number.isSafeInteger(until) && until >= 0 && until <= now &&
    hidden === false && fresh === false && Array.isArray(requests) &&
    requests.every(t => Number.isSafeInteger(t) && t >= 0 && t <= now) &&
    Number.isSafeInteger(limit) && limit >= 1 && limit <= 24 &&
    requests.filter(t => t > now - 3600000).length < limit;
}
