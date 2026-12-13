import { canonical, positiveId } from './proposal-repo.mjs';
import { readProposals } from './proposal-feed.mjs';
import { proposalRecord } from './proposal-record.mjs';
import { proposalHistory } from './proposal-history.mjs';

export async function trackProposal(key, get, approved) {
  if (!canonical(key?.repo) || !positiveId(key.id)) return { state: 'unknown', url: null };
  if (Array.isArray(approved) && approved.some(row => row?.repo === key.repo && row.id === key.id)) {
    return { state: 'listed', url: 'https://github.com/' + key.repo };
  }
  const { records, complete } = await readProposals(get, proposalRecord);
  const { state, record } = proposalHistory(key, records, complete);
  return { state, url: record?.url ?? null };
}
