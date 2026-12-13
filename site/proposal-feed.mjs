import { positiveId } from './proposal-repo.mjs';

export async function readProposals(get, parse) {
  const records = [], seen = new Set(), pages = new Set();
  try {
    for (let page = 1; page <= 20; page++) {
      const batch = await get(page);
      if (!Array.isArray(batch) || batch.length > 100) break;
      const signature = batch.map(i => i?.number).join(',');
      if (pages.has(signature)) break;
      pages.add(signature);
      for (const issue of batch) {
        if (!positiveId(issue?.number)) return { records, complete: false };
        const record = parse(issue);
        if (record && record.number === issue.number && !seen.has(record.number)) {
          seen.add(record.number);
          records.push(record);
        }
      }
      if (batch.length < 100) return { records, complete: true };
    }
  } catch { /* A partial feed can confirm an existing issue, never the absence of one. */ }
  return { records, complete: false };
}
