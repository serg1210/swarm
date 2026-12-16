// Decimal literals stay as strings so the compiler can choose their precision.
export function lex(source) {
  if (typeof source !== 'string') throw new TypeError('Expected source text');
  const tokens = [];
  const pattern = /\s+|[0-9]+|[+*()-]/y;
  while (pattern.lastIndex < source.length) {
    const offset = pattern.lastIndex;
    const match = pattern.exec(source);
    if (!match) throw new SyntaxError('Unexpected character at offset ' + offset);
    if (!/^\s/.test(match[0])) tokens.push(match[0]);
  }
  return tokens;
}
