import { validTask } from './catalog-entries.mjs';

const MAX_TITLE = 160;
// Controls, bidi marks, zero-width and blank-looking characters. \t\n\v\f\r and U+0085 fold to
// spaces instead; the joiners U+200C/U+200D are handled by KEPT_JOINER.
const INVISIBLE = /[\x00-\x08\x0e-\x1f\x7f-\x84\x86-\x9f\u{ad}\u{61c}\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}-\u{2069}\u{2800}\u{3164}\u{feff}]/gu;
// Scripts whose spelling needs ZWNJ/ZWJ (Persian, Indic and others). Between Latin letters, at
// either end or repeated, a joiner only hides a spoof ("pay\u{200d}pal"), so it goes.
const JOINING = `[${'Arab Syrc Nkoo Mong Deva Beng Guru Gujr Orya Taml Telu Knda Mlym Sinh'.split(' ').map(s => `\\p{scx=${s}}`).join('')}]`;
const KEPT_JOINER = new RegExp(`(?<=${JOINING})[\\u{200c}\\u{200d}](?=${JOINING})|(?<=[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\u{fe0f}])\\u{200d}(?=\\p{Extended_Pictographic})`, 'uy');
const keepJoiner = (s, i) => ((KEPT_JOINER.lastIndex = i), KEPT_JOINER.test(s));

function publicTitle(title) {
  const visible = title.replace(INVISIBLE, '').replace(/[\u{200c}\u{200d}]/gu, (j, i, s) => (keepJoiner(s, i) ? j : ''));
  const points = Array.from(visible.replace(/[\s\x85]+/g, ' ').trim());
  return points.length > MAX_TITLE ? points.slice(0, MAX_TITLE - 1).join('').trimEnd() + '\u{2026}' : points.join('');
}

export function publicTasks(project, tasks) {
  const result = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!validTask(t?.ref) || t.ref.split('/')[0] !== project || typeof t.title !== 'string' ||
        !['open','done'].includes(t.state) || result.get(t.ref)?.state === 'done') continue;
    const title = publicTitle(t.title);
    if (!title) continue;
    const { ref, state } = t;
    result.set(ref, { ref, title, size: ['S','M','L'].includes(t.size) ? t.size : 'M', state });
  }
  return [...result.values()];
}
