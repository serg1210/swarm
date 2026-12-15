const precedence = new Map([['+', 1], ['-', 1], ['*', 2], ['NEG', 3]]);
const instruction = new Map([['+', 'ADD'], ['-', 'SUB'], ['*', 'MUL'], ['NEG', 'NEG']]);

// Emit postfix directly. Keep pending unary minuses until their operand is complete.
export function parse(tokens) {
  if (!Array.isArray(tokens)) throw new TypeError('Expected a token array');
  const code = [], ops = [];
  const emit = () => code.push(instruction.get(ops.pop()));
  let needValue = true;
  for (const [i, token] of tokens.entries()) {
    if (needValue) {
      if (token === '-') ops.push('NEG');
      else if (token === '(') ops.push(token);
      else if (typeof token === 'string' && /^[0-9]+$/.test(token)) {
        code.push('PUSH ' + token);
        needValue = false;
      } else throw new SyntaxError('Expected an operand at token ' + i);
    } else if (token === ')') {
      while (ops.length && ops.at(-1) !== '(') emit();
      if (ops.pop() !== '(') throw new SyntaxError('Unmatched ) at token ' + i);
    } else if (token === '+' || token === '-' || token === '*') {
      while (precedence.get(ops.at(-1)) >= precedence.get(token)) emit();
      ops.push(token);
      needValue = true;
    } else throw new SyntaxError('Expected an operator at token ' + i);
  }
  if (needValue) throw new SyntaxError('Missing operand');
  while (ops.length) {
    if (ops.at(-1) === '(') throw new SyntaxError('Unmatched (');
    emit();
  }
  return code;
}
