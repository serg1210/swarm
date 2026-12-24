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

/**
 * The installed agent CLIs with whether each is signed in: true, false, or null when Swarm cannot
 * tell (no probe for that CLI, or the probe did not answer). Asking costs no request.
 */
export async function runnerLogins() {
  const out = [];
  for (const name of await detectRunners()) {
    const loggedIn = runners[name].loggedIn ? await runners[name].loggedIn().catch(() => null) : null;
    out.push({ name, loggedIn, ...(loggedIn === false ? { fix: runners[name].loginCommand } : {}) });
  }
  return out;
}

/**
 * Which of those a run can use, and which need a sign-in first. Only a CLI that says it is signed
 * out is held back: a wrong "signed out" would switch off a runner that works, so doubt never does.
 */
export function splitLogins(logins) {
  return {
    usable: logins.filter((l) => l.loggedIn !== false).map((l) => l.name),
    signedOut: logins.filter((l) => l.loggedIn === false).map(({ name, fix }) => ({ name, fix })),
  };
}

/** One sentence naming each signed-out CLI and its fix, to end an error with; empty when there is none. */
export const signInHint = (signedOut) => signedOut.map((s) => ` ${s.name} is signed out: run ${s.fix}.`).join('');

/**
 * Doctor's lines about the agent CLIs. A signed-out one fails the check only when nothing else can
 * do the work; otherwise it is named, with its fix, beside the ones that can.
 */
export function loginChecks(logins) {
  const { usable, signedOut } = splitLogins(logins);
  if (!usable.length && signedOut.length) return signedOut.map((s) => ({ ok: false, label: `agent CLI: ${s.name} is signed out`, detail: `run: ${s.fix}` }));
  return [{ ok: usable.length > 0, label: `agent CLI: ${usable.join(', ') || 'none'}`, detail: signInHint(signedOut).trim() || `${agentNames.join(', ')}, signed in with your own plan or key` }];
}
