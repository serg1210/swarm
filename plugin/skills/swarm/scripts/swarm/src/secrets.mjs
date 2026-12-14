// A last check before anything is published: refuse a change that adds a credential. Task text
// and repository content are untrusted, so an agent can be steered into copying ~/.ssh, ~/.aws,
// gh tokens or the Swarm identity into a file (issue #239). Few, high-precision patterns only.
// No leading \b: a token glued to a word or an escape (`token_ghp_…`, `\nghp_…`) still counts.
const PATTERNS = [
  ['a private key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/g],
  ['a GitHub token', /gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}/g],
  ['an AWS access key', /(?:AKIA|ASIA)[0-9A-Z]{16}/g],
  ['an AWS secret key', /aws_secret_access_key\s*[=:]\s*["']?[A-Za-z0-9/+]{40}/gi],
  ['a Slack token', /xox[baprs]-[A-Za-z0-9-]{10,}/g],
  ['an Anthropic API key', /sk-ant-[A-Za-z0-9_-]{20,}/g],
  // The bare legacy form keeps a boundary: `task-`/`disk-` plus a 32-char hash is ordinary code.
  // An escape such as `\n` right before it still counts as a boundary.
  ['an OpenAI API key', /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|(?:(?<![A-Za-z0-9])|(?<=\\[nrt]))sk-[A-Za-z0-9]{32,}|sk-[A-Za-z0-9_-]{10,}T3BlbkFJ/g],
  ['a Google API key', /AIza[0-9A-Za-z_-]{35}/g],
];

// AWS's documented example keys and filler such as `sk-xxxx…` or `ghp_0000…` are docs, not secrets.
const placeholder = (m) => /EXAMPLE/.test(m) || new Set(m.slice(-16)).size <= 2;

// Raw string values of an object, keys included, so JSON escaping never hides a token.
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...strings(x)]) : []);

// shortcut: the base64 `swarm identity export` (SWARM_IDENTITY) form of the key is not matched;
// add exportIdentity(identity) as a second exact value if that ever shows up outside the env.
/** Kinds of secret in a string, or in any string inside an object. Never the matched text. */
export function kindsIn(value, privateKey) {
  const text = strings(value).join('\n');
  const kinds = PATTERNS.filter(([, re]) => [...text.matchAll(re)].some(([m]) => !placeholder(m))).map(([kind]) => kind);
  if (privateKey?.length >= 32 && text.includes(privateKey)) kinds.push('your Swarm identity private key');
  return kinds;
}

/**
 * Scan the added lines and added file names of a unified diff. `privateKey` is the volunteer's
 * Swarm identity key, matched by exact value. Returns [{ file, kind }], never the matched text.
 */
export function findSecrets(patch, { privateKey } = {}) {
  const found = new Map();
  const add = (file, kinds) => kinds.forEach((kind) => found.set(`${file}\0${kind}`, { file, kind }));
  let file = null;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) inHunk = false;
    else if (!inHunk && line.startsWith('+++ ')) {
      file = line.slice(4).replace(/^b\//, '');
      add('a file name', kindsIn(file, privateKey)); // labelled, since the name itself is the secret
    } else if (line.startsWith('@@')) inHunk = true;
    else if (inHunk && line.startsWith('+')) add(file, kindsIn(line.slice(1), privateKey));
  }
  return [...found.values()];
}

/**
 * Throw if the change (a patch), or agent-written text about to be published (`published`:
 * { label: string or object }), carries a secret. The message names files or labels and kinds only.
 */
export function refuseSecrets(patch, identity, published = {}) {
  const privateKey = identity?.privateKey;
  const hits = findSecrets(patch, { privateKey });
  for (const [file, value] of Object.entries(published)) hits.push(...kindsIn(value, privateKey).map((kind) => ({ file, kind })));
  if (!hits.length) return;
  throw new Error(`Refusing to submit: the change adds what looks like a secret. Nothing was pushed.\n${hits.map((h) => `- ${h.file}: ${h.kind}`).join('\n')}`);
}
