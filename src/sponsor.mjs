// Discovery only. Never run commands supplied by a repository or interpret silence as
// permission to publish. The caller supplies files at a pinned revision and GitHub data.

export function detectVerify(files = {}) {
  const checks = [];
  if (!files || typeof files !== 'object') return checks;
  const has = (path) => Object.hasOwn(files, path) && typeof files[path] === 'string';
  if (has('package.json')) {
    let test;
    try { test = JSON.parse(files['package.json'].replace(/^\uFEFF/, '')).scripts?.test; }
    catch { /* Broken metadata in one language must not hide checks in another. */ }
    if (typeof test === 'string' && test.trim() && !/\bno\s+tests?\s+specified\b/i.test(test)) checks.push({ name: 'npm', run: 'npm test' });
  }
  if (['pyproject.toml', 'setup.cfg', 'pytest.ini'].some(has) &&
      Object.keys(files).some((path) => has(path) && /(?:^|\/)(?:tests\/.+|test_[^/]+\.py)$/.test(path))) {
    checks.push({ name: 'pytest', run: 'python -m pytest' });
  }
  if (has('Cargo.toml')) checks.push({ name: 'cargo', run: 'cargo test' });
  if (has('go.mod')) checks.push({ name: 'go', run: 'go test ./...' });
  return checks;
}

export function isPolicyPath(path) {
  if (typeof path !== 'string') return false;
  if (path === '.swarm-optout') return true;
  if (path.includes('/') && !/^(?:docs|\.github)\//i.test(path)) return false;
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (name.includes('.') && !/\.(?:mdx?|markdown|rst|txt|adoc|asciidoc)$/i.test(name)) return false;
  return /^(?:contributing|contributions?|readme|agents|pull request template|code of conduct)\b|\b(?:ai|llms?|artificial intelligence)\b/i.test(name.replace(/[._-]/g, ' '));
}

// Match explicit refusals in a single clause so an unrelated rule elsewhere in the
// document cannot turn a request for AI disclosure into a ban.
function bansAI(text) {
  const plain = text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/[\p{Pd}*_~\x60]/gu, ' ');
  return plain.split(/[.!?;]|\n\s*\n|,\s+(?:but|and)\s+/).some((clause) => {
    const line = clause.replace(/\s+/g, ' ')
      .replace(/\b(?:not|never|don't|won't|isn't|aren't) (?:automatically )?(?:ban(?:ned)?|prohibit(?:ed)?|reject(?:ed)?|forbid(?:den)?|disallow(?:ed)?)\b/g, '');
    if (!/\b(?:ai|llms?|artificial intelligence|large language models?|chatgpt|copilot)\b/.test(line)) return false;
    return /\bno (?:use of )?(?:generative )?(?:ai|llms?|artificial intelligence|chatgpt|copilot)\b/.test(line)
      || /\b(?:not|never|no longer|cannot|don't|can't|won't|mustn't) (?:accept|allow|permit|use|submit|welcome|merge|review|send|open|support|consider)\b/.test(line)
      || /\b(?:not|never|no longer|aren't|isn't|cannot|can't|won't) (?:be )?(?:accepted|allowed|permitted|welcome|merged|reviewed|supported|considered|used|submitted)\b/.test(line)
      || /\b(?:reject|prohibit|ban|forbid|disallow|decline|prohibited|forbidden|banned|disallowed|rejected|declined|refused|will be closed|automatically closed|closed without review)\b/.test(line);
  });
}

const singleLine = (s) => s.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').trim();

/** An automated veto, never an authorization to submit. */
export function consent(files, { topics = [] } = {}) {
  if (!files || typeof files !== 'object' || Array.isArray(files) || !Array.isArray(topics) || topics.some((t) => typeof t !== 'string')) {
    return { ok: false, reason: 'Incomplete repository policy data.' };
  }
  if (Object.hasOwn(files, '.swarm-optout')) return { ok: false, reason: 'Found .swarm-optout.' };
  if (topics.some((t) => t.trim().toLowerCase() === 'no-swarm')) return { ok: false, reason: 'Found the no-swarm topic.' };
  for (const [path, text] of Object.entries(files)) {
    if (!isPolicyPath(path)) continue;
    if (typeof text !== 'string') return { ok: false, reason: 'Could not read ' + singleLine(path) };
    if (bansAI(text)) return { ok: false, reason: 'AI contributions restricted in ' + singleLine(path) };
  }
  return { ok: true, reason: 'No opt-out found. Publication still requires affirmative permission.' };
}

const validRepo = (repo) => typeof repo === 'string' && /^[a-z0-9][a-z0-9_-]{0,38}\/(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/i.test(repo);

export function validateRepo(repo) {
  if (!validRepo(repo)) throw new Error('Expected a GitHub repository as owner/name.');
  return repo;
}

const label = (s) => typeof s === 'string' ? s.trim().toLowerCase() : '';
const empty = (issue, field) => !Object.hasOwn(issue, field) || (Array.isArray(issue[field]) && issue[field].length === 0);

/** The GitHub adapter must look up open links. Pass null for an inconclusive lookup. */
export function tasksFromIssues(issues, { labels = ['good first issue', 'help wanted'], max = 20, repo } = {}) {
  if (!Array.isArray(issues) || !Array.isArray(labels) || !Number.isSafeInteger(max) || max < 1) return [];
  const target = repo === undefined ? null : validateRepo(repo).toLowerCase();
  const wanted = new Set(labels.map(label).filter(Boolean));
  const tasks = new Map();
  for (const issue of issues) {
    const n = issue?.number;
    if (!Number.isSafeInteger(n) || n < 1) continue;
    const url = issue.html_url;
    const match = typeof url === 'string' && /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/([1-9]\d*)$/.exec(url);
    if (!match || !validRepo(match[1]) || match[2] !== String(n) || (target && match[1].toLowerCase() !== target)) continue;
    const title = typeof issue.title === 'string' && singleLine(issue.title).slice(0, 120).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
    if (!title || issue.state !== 'open' || Object.hasOwn(issue, 'pull_request') || issue.assignee != null ||
        !empty(issue, 'assignees') || !empty(issue, 'linkedPullRequests') || !Array.isArray(issue.labels) ||
        !issue.labels.some((item) => wanted.has(label(typeof item === 'string' ? item : item?.name)))) {
      // Paginated results can overlap. A conflicting copy vetoes the issue.
      tasks.set(n, null);
    } else if (!tasks.has(n)) {
      tasks.set(n, { id: 'issue-' + n, title, issue: n, url, size: 'M', status: 'ready' });
    }
  }
  return [...tasks.values()].filter(Boolean).slice(0, max);
}

export function sponsorProject({ repo, files, issues, topics }) {
  validateRepo(repo);
  const policy = consent(files, { topics });
  if (!policy.ok) throw new Error('No consent: ' + policy.reason);
  const verify = detectVerify(files);
  if (!verify.length) throw new Error('No checks: no supported test entry point found in ' + repo);
  return {
    id: 'sponsored-' + repo.toLowerCase().replace('/', '--'), repo, name: repo, sponsored: true,
    verify, tasks: tasksFromIssues(issues, { repo }), limits: { maxOpenPulls: 2 },
  };
}
