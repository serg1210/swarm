import * as claude from './claude.mjs';
import * as codex from './codex.mjs';
import * as hermes from './hermes.mjs';
import * as opencode from './opencode.mjs';
import * as mock from './mock.mjs';
import { which } from '../util.mjs';

export const runners = { claude, codex, hermes, opencode, mock };

/** The real agent CLIs a volunteer can use, in preference order. */
export const agentNames = Object.keys(runners).filter((n) => n !== 'mock');

/** The ones offered for a guided first contribution (`first`, `connect`, the site's picker). */
export const guidedNames = agentNames.filter((n) => runners[n].guided !== false);

export function getRunner(name) {
  const r = Object.hasOwn(runners, name) && runners[name];
  if (!r) throw new Error(`Unknown runner "${name}". Available: ${Object.keys(runners).join(', ')}`);
  return r;
}

/** Agent CLIs installed on this machine, in preference order. */
export async function detectRunners() {
  const found = [];
  for (const n of agentNames) if (await which(n)) found.push(n);
  return found;
}
