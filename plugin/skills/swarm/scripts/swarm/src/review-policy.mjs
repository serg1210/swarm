// Runs only from the trusted default branch. PR content is data, never imported or executed.
import { reviewDocument } from './board/review-comment.mjs';
import { verifyDoc } from './identity.mjs';
import { ownerAgentReview, ownerMayApprove, requiredQuorum } from './quorum.mjs';
import { matchesAny } from './util.mjs';

/** `projects` is every manifest in the trusted checkout, by project id. */
export function policyFor(files, projects) {
  if (!files.length) throw new Error('No changed files');
  const paths = files.flatMap(f => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]);
  if (paths.some(p => typeof p !== 'string' || !p || /[\r\n\u2028\u2029]/u.test(p))) throw new Error('Invalid path');
  // A release also ships a copy of the CLI. Apply the same tiers to that copy.
  const all = paths.map(p => p.replace(/^plugin\/skills\/swarm\/scripts\/swarm\//, ''));
  const ids = Object.keys(projects);
  // A file is judged by the projects whose paths or receipts it is under. A file under none of them
  // (CI, the root manifest) is judged by `core`, the project `swarm adopt` creates, or by every
  // project where there is no core: the strictest reading. A project that names no paths, or whose
  // paths are not a list of globs, covers the whole repository: it judges every file as well, never in
  // place of core. A bad manifest on the default branch must not stop every pull request, its fix included.
  const rest = Object.hasOwn(projects, 'core') ? ['core'] : ids;
  const globs = id => Array.isArray(projects[id].paths) && projects[id].paths.every(g => typeof g === 'string');
  const whole = ids.filter(id => !globs(id));
  const judges = (p) => {
    const receipts = /^\.swarm\/receipts\/([^/]+)\//.exec(p)?.[1];
    const own = receipts !== undefined && Object.hasOwn(projects, receipts) ? [receipts] : ids.filter(id => globs(id) && matchesAny(p, projects[id].paths));
    return [...whole, ...(own.length ? own : rest)];
  };
  const judging = [...new Set(all.flatMap(judges))].map(id => projects[id]);
  const need = Math.max(...judging.map(p => requiredQuorum(p, all)));
  if (!Number.isSafeInteger(need) || need < 1) throw new Error('Invalid quorum');
  return { need, allowOwner: judging.every(ownerMayApprove), ownerAgent: judging.every(ownerAgentReview) };
}

function valid(doc) {
  try {
    return doc?.v === 1 && typeof doc.signer?.publicKey === 'string' && verifyDoc(doc).ok;
  } catch { return false; }
}

// A Swarm review signs the work commit. The only commit after it must add its receipt alone.
export function receiptFor(head, commit, blob) {
  const [file] = commit.files;
  if (commit.sha !== head || commit.parents.length !== 1 || commit.files.length !== 1 ||
      file.status !== 'added' || file.sha !== blob.sha || blob.encoding !== 'base64') throw new Error('Invalid receipt commit');
  const doc = JSON.parse(Buffer.from(blob.content, 'base64').toString('utf8'));
  if (!valid(doc) || doc.kind !== 'receipt' || doc.work !== commit.parents[0].sha ||
      file.filename !== `.swarm/receipts/${doc.project}/${doc.task}/${doc.signer.id}.json`) throw new Error('Invalid receipt');
  return doc;
}

function signedVote(body, receipt) {
  if (!receipt) return;
  const doc = reviewDocument(body);
  if (!valid(doc) || doc.kind !== 'review' || doc.work !== receipt.work ||
      doc.project !== receipt.project || doc.task !== receipt.task || doc.submitter !== receipt.signer.id ||
      !['approve', 'reject'].includes(doc.verdict)) return;
  return { verdict: doc.verdict, key: doc.signer.id };
}

export function decide({ pr, owner, trusted, policy, receipt, comments, reviews }) {
  const author = pr.user.id;
  const self = policy.allowOwner && author === owner;
  const eligible = u => u?.type === 'User' && Number.isSafeInteger(u.id) &&
    (u.id === owner || trusted.has(u.id)) && (u.id !== author || self);
  // Keep independent channels separate. A comment cannot silently override a GitHub block.
  const native = new Map();
  const signed = new Map();
  const manual = new Map();
  let agent = null;
  for (const r of reviews) {
    if (!eligible(r.user) || r.user.id === author) continue;
    if (r.state === 'CHANGES_REQUESTED') native.set(r.user.id, { verdict: 'reject' });
    if (r.state === 'DISMISSED') native.set(r.user.id, { verdict: 'dismissed' });
    if (r.state === 'APPROVED') native.set(r.user.id, { verdict: r.commit_id === pr.head.sha ? 'approve' : 'stale' });
  }
  // Server order and authenticated account IDs, never the reviewer's clock or display name.
  for (const c of comments) {
    // GitHub preserves the original author even when a collaborator edits the body.
    if (!eligible(c.user) || !c.created_at || c.created_at !== c.updated_at) continue;
    const body = (c.body || '').replaceAll('\r\n', '\n').trim();
    if (c.user.id === owner && body === 'Swarm approve ' + pr.head.sha) manual.set(owner, { verdict: 'approve' });
    if (c.user.id === owner && body === 'Swarm reject ' + pr.head.sha) manual.set(owner, { verdict: 'reject' });
    // An agent's verdict, posted by the owner in its own comment, on this exact head.
    if (c.user.id === owner && body === 'Swarm agent approve ' + pr.head.sha) agent ??= 'approve';
    if (c.user.id === owner && body === 'Swarm agent reject ' + pr.head.sha) agent = 'reject';
    const vote = signedVote(body, receipt);
    if (!vote || (vote.key === receipt.signer.id && c.user.id !== author)) continue;
    signed.set(c.user.id, vote);
  }
  const accounts = new Set();
  const keys = new Set();
  for (const channel of [native, manual, signed]) {
    for (const [id, vote] of channel) {
      if (vote.verdict === 'reject') return { state: 'failure', description: 'Changes requested' };
      if (vote.verdict !== 'approve' || accounts.has(id) || (vote.key && keys.has(vote.key))) continue;
      if (vote.key) keys.add(vote.key);
      accounts.add(id);
    }
  }
  if (agent === 'reject') return { state: 'failure', description: 'Changes requested by agent review' };
  const own = accounts.has(author);
  const independent = accounts.size - Number(own);
  // Only on the owner's own change, only next to the owner's approval, and for one approval at most.
  const byAgent = Number(Boolean(policy.ownerAgent && self && own && agent === 'approve' && accounts.size < policy.need));
  const label = own ? (independent ? 'Owner-approved + independent review' : byAgent ? 'Owner-approved + agent review' : 'Owner-approved') :
    (independent ? 'Independently reviewed' : 'Awaiting review');
  const approvals = accounts.size + byAgent;
  const count = `${approvals}/${policy.need}`;
  if (approvals >= policy.need) return { state: 'success', description: label + ' (' + count + ')' };
  const hint = self && !own ? 'owner or independent approval needed' :
    policy.ownerAgent && self && agent !== 'approve' && accounts.size + 1 >= policy.need ? 'independent approval or agent review needed' :
    'independent approval needed';
  return { state: 'pending', description: `${label} (${count}) - ${hint}` };
}
