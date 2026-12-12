// Queue activity is live. Only the repository snapshot can attest to a signed merge.
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
function clock(value) {
  const date = new Date(value);
  return value && Number.isFinite(+date)
    ? date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'time unknown';
}

export function impactSummary({ projects = [], impact, generatedAt, live, syncedAt }) {
  const sum = field => projects.reduce((total, project) => total + count(project[field]), 0);
  const reports = count(impact?.reports);
  const receipts = count(impact?.receipts);
  const tokens = count(impact?.tokens);
  const measured = reports > 0 && tokens > 0 && reports <= receipts;
  const queue = live ? 'GitHub updated ' + clock(syncedAt) : 'Snapshot only · check availability in the CLI';
  return {
    merged: impact ? count(impact.merged).toLocaleString() : '—',
    open: live ? String(sum('open')) : '—',
    review: live ? String(sum('review')) : '—',
    tokens: measured ? tokens.toLocaleString() : '—',
    coverage: measured ? 'Reported by ' + reports + ' of ' + receipts + ' receipts' : 'No usage reported',
    freshness: queue + ' · Ledger built ' + clock(generatedAt),
  };
}
