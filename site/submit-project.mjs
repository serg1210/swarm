import { proposalRepo } from './proposal-repo.mjs';
import { eligibility } from './proposal-eligibility.mjs';
import { proposalDraft } from './proposal-draft.mjs';

export async function prepareProposal(input, goal, lookup) {
  const repo = proposalRepo(input);
  if (!repo) return { state: 'invalid' };
  let response;
  try { response = await lookup(repo); }
  catch { return { state: 'retry' }; }
  const state = eligibility(repo, response);
  if (state !== 'eligible') return { state };
  const id = response.data.id;
  const url = proposalDraft({ repo, id, goal });
  // A visitor with a share link can check an existing issue without entering a goal.
  return url ? { state: 'draft', repo, id, url } : { state: 'goal', repo, id };
}
