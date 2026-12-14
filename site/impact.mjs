// Queue activity is live. Only the repository snapshot can attest to a signed merge.
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
function clock(value) {
  const date = new Date(value);
  return value && Number.isFinite(+date)
    ? date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'time unknown';
}

export function impactSummary({ projects = [], impact, generatedAt, live, syncedAt, openPRs, prsFresh = live, partial = false }) {
  const sum = field => projects.reduce((total, project) => total + count(project[field]), 0);
  const reports = count(impact?.reports);
  const receipts = count(impact?.receipts);
  const tokens = count(impact?.tokens);
  const measured = reports > 0 && tokens > 0 && reports <= receipts;
  const queue = live ? 'GitHub updated ' + clock(syncedAt)
    : partial && syncedAt ? 'Partial data · oldest update ' + clock(syncedAt) + ' · check availability on GitHub'
    : 'Snapshot only · check availability in the CLI';
  return {
    merged: impact ? count(impact.merged).toLocaleString() : '—',
    open: live ? String(sum('open')) : '—',
    review: openPRs != null ? String(count(openPRs)) + (prsFresh ? '' : ' last seen') : live ? String(sum('review')) : '—',
    tokens: measured ? tokens.toLocaleString() : '—',
    coverage: measured ? 'Reported by ' + reports + ' of ' + receipts + (receipts === 1 ? ' receipt' : ' receipts') : 'No usage reported',
    freshness: queue + ' · Ledger built ' + clock(generatedAt),
  };
}
