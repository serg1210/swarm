/**
 * Skeleton of a task file that `parseFrontmatter` in util.mjs reads back exactly.
 * Every value is written as JSON, so a title like `42`, `true` or `[draft] x` stays a string.
 */
const SIZES = ['S', 'M', 'L'];

function stringList(value, name) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new TypeError(`${name} must be a list of strings`);
  }
  return value;
}

export function taskTemplate({ title, size = 'S', paths = [], verify = [] } = {}) {
  if (typeof title !== 'string') throw new TypeError('title is required');
  const t = title.trim();
  if (!t) throw new TypeError('title must not be empty');
  if (/[\r\n]/.test(t)) throw new TypeError('title must be a single line');
  if (!SIZES.includes(size)) throw new RangeError(`size must be one of ${SIZES.join(', ')}, got ${JSON.stringify(size)}`);
  const p = stringList(paths, 'paths');
  const v = stringList(verify, 'verify');

  const lines = ['---', `title: ${JSON.stringify(t)}`, `size: ${JSON.stringify(size)}`, `paths: ${JSON.stringify(p)}`];
  if (v.length) lines.push(`verify: ${JSON.stringify(v)}`);
  lines.push(
    '---',
    '',
    '## Goal',
    'What should change, and why.',
    '',
    '## Acceptance',
    '- What a reviewer can check to know it is done.',
    '',
  );
  return lines.join('\n');
}
