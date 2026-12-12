import { activitySource } from './activity-source.mjs';
import { canPoll } from './activity-budget.mjs';

export function nextRead(samples, policy, ttl) {
  const { state } = activitySource(samples, policy.now, ttl);
  return { state, poll: canPoll({ ...policy, fresh: state === 'fresh' }) };
}

export const budgetKey = 'serg1210/swarm/request-times/v1';

// Call inside the shared Web Lock. Reserve each HTTP page before making the request.
export function reservePage(storage, policy) {
  const key = budgetKey;
  try {
    const requests = JSON.parse(storage.getItem(key) || '[]');
    if (!canPoll({ ...policy, requests, fresh: false })) return false;
    storage.setItem(key, JSON.stringify([...requests.filter(t => t > policy.now - 3600000), policy.now]));
    return true;
  } catch { return false; }
}
