import { lex } from './lex.mjs';
import { parse } from './parse.mjs';

export const compile = source => parse(lex(source));
