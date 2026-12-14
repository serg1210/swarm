import { validTask } from './catalog-entries.mjs';

const MAX_TITLE = 160;
// Controls, bidi marks, zero-width and blank-looking characters. \t\n\v\f\r and U+0085 fold to
// spaces instead; the joiners U+200C/U+200D are handled by KEPT_JOINER.
const INVISIBLE = /[\x00-\x08\x0e-\x1f\x7f-\x84\x86-\x9f\u{ad}\u{61c}\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}-\u{2069}\u{2800}\u{3164}\u{feff}]/gu;
// Scripts whose spelling needs ZWNJ/ZWJ (Persian, Indic and others): kept between two letters of
// the same one. Between Latin letters, mixed scripts, at either end or repeated, a joiner only
// hides a spoof ("pay\u{200d}pal"), so it goes. After a virama it also ends a word (Malayalam
// chillu, Bengali khanda ta), and in an emoji sequence it joins the emoji.
const SAME_SCRIPT = 'Arab Syrc Nkoo Mong Deva Beng Guru Gujr Orya Taml Telu Knda Mlym Sinh'.split(' ').map(x => `(?<=\\p{scx=${x}})[\\u{200c}\\u{200d}](?=\\p{scx=${x}})`);
const AFTER_VIRAMA = '(?<=[\\u{94d}\\u{9cd}\\u{a4d}\\u{acd}\\u{b4d}\\u{bcd}\\u{c4d}\\u{ccd}\\u{d4d}\\u{dca}])[\\u{200c}\\u{200d}]';
const IN_EMOJI = '(?<=[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\u{fe0f}])\\u{200d}(?=\\p{Extended_Pictographic})';
const KEPT_JOINER = new RegExp([...SAME_SCRIPT, AFTER_VIRAMA, IN_EMOJI].join('|'), 'uy');
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const keepJoiner = (s, i) => ((KEPT_JOINER.lastIndex = i), KEPT_JOINER.test(s));

function publicTitle(title) {
  const visible = title.replace(INVISIBLE, '').replace(/[\u{200c}\u{200d}]/gu, (j, i, s) => (keepJoiner(s, i) ? j : ''));
  const text = visible.replace(/[\s\x85]+/g, ' ').trim();
  if (Array.from(text).length <= MAX_TITLE) return text;
  // Cut on a grapheme boundary so an emoji sequence or a conjunct is never split before the ellipsis.
  let cut = '';
  let points = 0;
  for (const { segment } of GRAPHEMES.segment(text)) {
    points += Array.from(segment).length;
    if (points > MAX_TITLE - 1) break;
    cut += segment;
  }
  return cut.trimEnd() + '\u{2026}';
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
