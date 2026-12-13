export function canPoll(policy) {
  const { now, requests, until, hidden, fresh } = policy || {};
  if (!(Number.isSafeInteger(now) && now >= 0 && Number.isSafeInteger(until) && until >= 0 && until <= now &&
    hidden === false && fresh === false && Array.isArray(requests) &&
    requests.every(t => Number.isSafeInteger(t) && t >= 0 && t <= now))) return false;
  // Keep a typical check (one comments page and two PR pages) for the visitor.
  const limit = policy.automatic ? 9 : 12;
  return requests.filter(t => t > now - 3600000).length < limit;
}
