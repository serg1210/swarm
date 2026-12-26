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

/** An optional one-line string, trimmed; `undefined` when absent. Limits match lint.mjs. */
function optionalLine(value, name, max) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  const s = value.trim();
  if (!s) throw new TypeError(`${name} must not be empty`);
  if (/[\r\n]/.test(s)) throw new TypeError(`${name} must be a single line`);
  if (s.length > max) throw new RangeError(`${name} must be at most ${max} characters`);
  return s;
}

export function taskTemplate({ title, size = 'S', paths = [], verify = [], outcome, feature, scope } = {}) {
  if (typeof title !== 'string') throw new TypeError('title is required');
  const t = title.trim();
  if (!t) throw new TypeError('title must not be empty');
  if (/[\r\n]/.test(t)) throw new TypeError('title must be a single line');
  if (!SIZES.includes(size)) throw new RangeError(`size must be one of ${SIZES.join(', ')}, got ${JSON.stringify(size)}`);
  if (scope !== undefined && !['must', 'cut'].includes(scope)) throw new RangeError('scope must be must or cut');
  const p = stringList(paths, 'paths');
  const v = stringList(verify, 'verify');
  if (v.some((cmd) => !cmd.trim())) throw new TypeError('verify must not have an empty command');
  const o = optionalLine(outcome, 'outcome', 120);
  const f = optionalLine(feature, 'feature', 60);

  const lines = ['---', `title: ${JSON.stringify(t)}`, `size: ${JSON.stringify(size)}`, `paths: ${JSON.stringify(p)}`];
  if (v.length) lines.push(`verify: ${JSON.stringify(v)}`);
  if (o !== undefined) lines.push(`outcome: ${JSON.stringify(o)}`);
  if (f !== undefined) lines.push(`feature: ${JSON.stringify(f)}`);
  if (scope !== undefined) lines.push(`scope: ${JSON.stringify(scope)}`);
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
