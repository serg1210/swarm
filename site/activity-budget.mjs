export function canPoll(policy) {
  const { now, requests, until, hidden, fresh } = policy || {};
  return Number.isSafeInteger(now) && now >= 0 && Number.isSafeInteger(until) && until >= 0 && until <= now &&
    hidden === false && fresh === false && Array.isArray(requests) &&
    requests.every(t => Number.isSafeInteger(t) && t >= 0 && t <= now) &&
    requests.filter(t => t > now - 3600000).length < 12;
}
