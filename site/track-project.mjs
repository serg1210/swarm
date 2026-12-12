import { proposalRecord } from './proposal-record.mjs';
import { proposalHistory } from './proposal-history.mjs';
import { readProposals } from './proposal-feed.mjs';
export async function trackProposal(key, get, approved) {
  const {records,complete} = await readProposals(get, proposalRecord);
  const {state,record} = proposalHistory(key, records, complete);
  if (approved.some(entry => entry.repo === key.repo && entry.id === key.id)) return {state:'listed',url:'https://github.com/' + key.repo};
  return {state,url:record?.url || null};
}
