export function starterCandidates(issues, taken, limit) {
  if (!Array.isArray(issues) || !Array.isArray(taken) || !Number.isSafeInteger(limit) || limit <= 0) return [];
  const seen = new Set(taken), picks = [];
  for (const i of issues) {
    if (!Number.isSafeInteger(i?.number) || i.number <= 0 || seen.has(i.number) || i.state !== 'open' ||
        i.locked !== false || 'pull_request' in i || !Array.isArray(i.assignees) || i.assignees.length || i.assignee ||
        typeof i.title !== 'string' || !i.title.trim() || /^\s*\[(swarm|pilot|project)\]/i.test(i.title) ||
        !Array.isArray(i.labels)) continue;
    const labels = i.labels.map(l => typeof l?.name === 'string' ? l.name.trim() : '');
    if (!labels.some(name => /^(good first issue|help wanted)$/i.test(name)) ||
        labels.some(name => /^(duplicate|invalid|wontfix)$/i.test(name))) continue;
    seen.add(i.number);
    picks.push(i.number);
    if (picks.length === limit) break;
  }
  return picks;
}
