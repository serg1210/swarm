// A README badge for a project's ledger: one self-contained SVG, nothing loaded from anywhere.

const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// No font metrics without dependencies, so text width is estimated: 11px sans-serif averages
// a little under 7px a character, with narrow and wide characters counted apart.
function textWidth(s) {
  let w = 0;
  for (const ch of String(s)) w += /[il.,:;|!' ]/.test(ch) ? 4 : /[mwMW@%]/.test(ch) ? 10 : 7;
  return w;
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function badgeSvg({ label = 'swarm', tasks, workers } = {}) {
  for (const [name, n] of [['tasks', tasks], ['workers', workers]]) {
    if (!Number.isInteger(n) || n < 0) throw new TypeError(`${name} must be a non-negative integer`);
  }
  const message = `${count(tasks, 'task')}, ${count(workers, 'worker')}`;
  const pad = 6;
  const left = textWidth(label) + pad * 2;
  const right = textWidth(message) + pad * 2;
  const width = left + right;
  const name = escapeXml(label);
  const full = `${name}: ${message}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20" role="img" aria-label="${full}">`,
    `<title>${full}</title>`,
    `<rect width="${left}" height="20" fill="#555"/>`,
    `<rect x="${left}" width="${right}" height="20" fill="#2a7d4f"/>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">`,
    `<text x="${left / 2}" y="14">${name}</text>`,
    `<text x="${left + right / 2}" y="14">${message}</text>`,
    `</g>`,
    `</svg>`,
  ].join('');
}
