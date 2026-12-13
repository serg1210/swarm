import { canonical, positiveId } from './proposal-repo.mjs';

export function eligibility(slug, response) {
  const { status, data } = response || {};
  if (status === 404 || status === 410 || status === 451) return 'unavailable';
  if (status !== 200) return 'retry';
  if (!canonical(slug) || !positiveId(data?.id) || data.private !== false ||
      data.disabled !== false || typeof data.full_name !== 'string') return 'unavailable';
  if (data.full_name.toLowerCase() !== slug) return 'moved';
  if (data.archived === true) return 'archived';
  return data.archived === false ? 'eligible' : 'unavailable';
}
