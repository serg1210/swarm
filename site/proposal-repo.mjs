import { adoptCommand } from './adopt.mjs';
import { validRepo } from './target-command.mjs';

// Match against the original path. URL normalization could silently remove dot segments.
export function proposalRepo(input) {
  if (typeof input !== 'string') return null;
  // Clone links end in .git, which is not part of the repository name.
  const address = input.trim().replace(/^(?:https:\/\/)?github\.com\//i, 'https://github.com/')
    .replace(/([^/])\.git(\/?)$/i, '$1$2');
  const value = /^[^/]+\/[^/]+\/$/.test(address) ? address.slice(0, -1) : address;
  const repo = adoptCommand(value)?.split(' ').at(-1);
  return validRepo(repo) ? repo.toLowerCase() : null;
}

export const positiveId = id => Number.isSafeInteger(id) && id > 0;
export const canonical = repo => typeof repo === 'string' && proposalRepo(repo) === repo;
