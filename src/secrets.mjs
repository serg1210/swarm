// A last check before anything is published: refuse a change that adds a credential. Task text
// and repository content are untrusted, so an agent can be steered into copying ~/.ssh, ~/.aws,
// gh tokens or the Swarm identity into a file (issue #239). Few, high-precision patterns only.
const PATTERNS = [
  ['a private key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{22,}/],
  ['an AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['an AWS secret key', /aws_secret_access_key\s*[=:]\s*["']?[A-Za-z0-9/+]{40}/i],
  ['a Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ['an Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['an OpenAI API key', /\bsk-proj-[A-Za-z0-9_-]{20,}|\bsk-[A-Za-z0-9]{32,}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
];

// shortcut: the base64 `swarm identity export` (SWARM_IDENTITY) form of the key is not matched;
// add exportIdentity(identity) as a second exact value if that ever shows up outside the env.
function kindsIn(text, privateKey) {
  const kinds = PATTERNS.filter(([, re]) => re.test(text)).map(([kind]) => kind);
  if (privateKey?.length >= 32 && text.includes(privateKey)) kinds.push('your Swarm identity private key');
  return kinds;
}

/**
 * Scan the added lines of a unified diff. `privateKey` is the volunteer's Swarm identity key,
 * matched by exact value. Returns [{ file, kind }], never the matched text.
 */
export function findSecrets(patch, { privateKey } = {}) {
  const found = new Map();
  let file = null;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) inHunk = false;
    else if (!inHunk && line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '');
    else if (line.startsWith('@@')) inHunk = true;
    else if (inHunk && line.startsWith('+')) {
      for (const kind of kindsIn(line.slice(1), privateKey)) found.set(`${file}\0${kind}`, { file, kind });
    }
  }
  return [...found.values()];
}

/**
 * Throw if the staged change, or agent-written text about to be published (`published`:
 * { label: text }), carries a secret. The message names files or labels and kinds only.
 */
export function refuseSecrets(patch, identity, published = {}) {
  const privateKey = identity?.privateKey;
  const hits = findSecrets(patch, { privateKey });
  for (const [file, text] of Object.entries(published)) hits.push(...kindsIn(String(text ?? ''), privateKey).map((kind) => ({ file, kind })));
  if (!hits.length) return;
  throw new Error(`Refusing to submit: the change adds what looks like a secret. Nothing was pushed.\n${hits.map((h) => `- ${h.file}: ${h.kind}`).join('\n')}`);
}
