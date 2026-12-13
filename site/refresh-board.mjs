import { activitySource } from './activity-source.mjs';
import { canPoll } from './activity-budget.mjs';

export function nextRead(samples, policy, ttl) {
  const { state } = activitySource(samples, policy.now, ttl);
  const allowed = canPoll({ ...policy, fresh: state === 'fresh' });
  // Spread idle fallback across the hour. Apply pacing only before starting a
  // feed so longer reads can finish. Every page still needs a reservation.
  const paced = allowed && policy.automatic && !policy.urgent &&
    policy.requests.filter(t => t > policy.now - 20 * 60000).length >= 3;
  return { state, poll: allowed && !paced };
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
