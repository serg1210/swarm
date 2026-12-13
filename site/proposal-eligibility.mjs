export function eligibility(repo, response) {
  if (response?.status === 404 || response?.status === 410) return 'unavailable';
  if (response?.status !== 200) return 'retry';
  const data = response.data;
  if (!Number.isSafeInteger(data?.id) || data.id < 1 || data.private !== false || data.disabled !== false) return 'unavailable';
  if (data.archived) return 'archived';
  return data.full_name?.toLowerCase() === repo ? 'eligible' : 'moved';
}
