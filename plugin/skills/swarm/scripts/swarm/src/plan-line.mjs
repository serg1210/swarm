// An agent writes its one-line plan after reading untrusted repository content, so the line is
// checked before anyone else sees it. When in doubt it is refused: the caller has the task title.
import { kindsIn } from './secrets.mjs';

const MAX_PLAN = 120;
// Line breaks, controls, bidi marks and characters that show nothing. The emoji selector may stay.
const HIDDEN = /(?!\ufe0f)[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u;

const MARKUP = [
  /`/,
  /!\[|\][([:]/, // image, link, reference
  /(\*\*|__)\S(?:.*\S)?\1/,
  /(?<![\p{L}\p{N}_])([*_])(?=\S).*\S\1(?![\p{L}\p{N}_])/u, // *emphasis*, but not 2*3*4 or snake_case
  /~\S(?:.*\S)?~/,
  /^\s*(?:#|>|(?:[-*+]|\d+[.)])(?:\s|$)|(?:[-*_=]\s*){3,}$)|^ {4}/, // heading, quote, list, rule, code
  /<[A-Za-z/!?]|-->/,
  /&(?:#\w+|[A-Za-z]\w*);/, // an entity can spell any of the above
  /\\[!-/:-@[-`{-~]/, // so can an escape; this also covers \\server\share
];

const LINKS = [
  /:\/\/|\bwww\./i,
  /\b(?:https?|ftp|file|mailto|xmpp|javascript|data):\S/i,
  // GitHub turns these into links by itself, and a mention also notifies someone.
  /(?<![\p{L}\p{N}_/])@[A-Za-z0-9]|[\w.+-]@[\w-]+\.[A-Za-z]/u,
  /(?<![\w./-])[\w-]+\/[\w.-]+#\d/,
];

const PATHS = [
  /(?<![\p{L}\p{N}_./*@)\]}])\/+[^\s/]/u, // a slash that starts a word, not the one in and/or
  /(?<![\p{L}\p{N}_])~(?:[A-Za-z_][\w.-]*)?[/\\]/u,
  /\$\{?HOME\b|USERPROFILE/i,
  /(?<![A-Za-z])[A-Za-z]:[\\/]/,
];

// Wider than secrets.mjs, which must not block real code: here a bare token prefix is enough.
const SECRETS = [
  /gh[pousr]_|github_pat_|AKIA|-----BEGIN/,
  /(?<![A-Za-z0-9])sk-(?:[A-Za-z0-9]{16}|(?=[\w-]*\d)[\w-]{16})/,
  /[A-Za-z0-9+]{32}/, // base64 or hex; the longest ordinary words are about 25 letters
];

// Base64 may also hold / - and _, as paths and slugs do. Random text changes between lower case,
// upper case and digits every few characters; names seldom do.
const looksRandom = (run) => run.match(/[a-z](?=[A-Z0-9+])|[A-Z](?=[0-9+])|[0-9+](?=[A-Za-z])/g)?.length > run.length / 6;
const hasSecret = (text) => kindsIn(text).length > 0
  || SECRETS.some((re) => re.test(text))
  || (text.match(/[\w+/-]{32,}/g) ?? []).some(looksRandom);

// Take out links to the project's own repository. The URL parser resolves `..`, `%2e%2e` and
// `user@host` the way a browser does, so a look-alike stays in the text and is refused there.
function withoutOwnLinks(text, repo) {
  const own = String(repo ?? '').toLowerCase();
  if (!/^[\w-]+\/[\w.-]+$/.test(own)) return text;
  const isOwn = (link) => {
    if (!URL.canParse(link)) return false;
    const url = new URL(link);
    const path = url.pathname.toLowerCase();
    return url.origin === 'https://github.com' && !url.username
      && (path.replace(/[.!]+$/, '') === `/${own}` || path.startsWith(`/${own}/`));
  };
  return text
    .replace(/https:\/\/[\w.~/?#=&%@+!$*-]+/gi, (link) => (isOwn(link) ? ' ' : link))
    .replace(/(?<![\w./-])[\w-]+\/[\w.-]+(?=#\d)/g, (ref) => (ref.toLowerCase() === own ? ' ' : ref));
}

/**
 * Check an agent's one-line plan before it is published. `repo` is "owner/name", the only
 * repository it may link to. Returns { ok, line }: the text unchanged, or '' when it is refused.
 */
export function cleanPlanLine(text, { repo } = {}) {
  const refused = { ok: false, line: '' };
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_PLAN || HIDDEN.test(text)) return refused;
  if (hasSecret(text) || MARKUP.some((re) => re.test(text))) return refused;
  const rest = withoutOwnLinks(text, repo);
  if ([...LINKS, ...PATHS].some((re) => re.test(rest))) return refused;
  return { ok: true, line: text };
}
