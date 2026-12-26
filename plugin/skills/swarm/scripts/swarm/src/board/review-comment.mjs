// GitHubBoard.postReview puts free-form notes (possibly including code fences)
// before the machine-readable document. Only the final signed section is evidence.
export const REVIEW_MARK = '<!-- swarm:review -->';
export const REVIEW_SECTION = '<details><summary>Signed review</summary>';

export function reviewDocument(body) {
  const text = (body || '').replaceAll('\r\n', '\n').trim();
  if (!text.startsWith(REVIEW_MARK)) return null;
  const start = '\n' + REVIEW_SECTION + '\n\n```json\n';
  const end = '\n```\n</details>';
  const index = text.lastIndexOf(start);
  // A host may add its own lines after the comment. The section ends at its own closing tag,
  // and only lines after that tag are ignored.
  const stop = index < 0 ? -1 : text.indexOf(end, index + start.length);
  if (stop < 0 || !['', '\n'].includes(text.slice(stop + end.length, stop + end.length + 1))) return null;
  try {
    const doc = JSON.parse(text.slice(index + start.length, stop));
    return doc?.kind === 'review' ? doc : null;
  } catch { return null; }
}
