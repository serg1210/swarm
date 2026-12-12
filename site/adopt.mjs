// Pages ships without src/. Mirror src/adopt.mjs and validateRepo from src/sponsor.mjs.
// Match the raw URL before a URL parser can strip credentials, ports or dot segments.
export function adoptCommand(input) {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  const repo = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/?$/.exec(value)?.[1] ?? value;
  if (!/^[a-z0-9][a-z0-9_-]{0,38}\/(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/i.test(repo)) return null;
  return 'npx github:serg1210/swarm adopt ' + repo;
}
