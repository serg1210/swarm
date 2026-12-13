export function proposalRepo(input) {
  if (typeof input !== 'string') return null;
  const slug = input.trim().toLowerCase().replace(/^(?:https:\/\/)?github\.com\//, '').replace(/\/$/, '');
  const path = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[a-z0-9_.-]{1,100}$/;
  return path.test(slug) && !/\/\.{1,2}$/.test(slug) ? slug : null;
}
