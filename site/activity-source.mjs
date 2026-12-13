export function activitySource(samples, now, ttl) {
  let sample = null;
  for (const s of Array.isArray(samples) ? samples : []) {
    if (!Number.isSafeInteger(s?.at) || s.at < 0 || s.at > now || now - s.at >= 86400000 || !Array.isArray(s.rows) ||
        !['pages', 'github'].includes(s.source)) continue;
    if (!sample || s.at > sample.at || (s.at === sample.at && s.source === 'pages')) sample = s;
  }
  return { sample, state: !sample ? 'unknown' : !sample.failed && now - sample.at < ttl ? 'fresh' : 'stale' };
}
