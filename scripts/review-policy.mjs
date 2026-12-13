// Runs only from the trusted default branch. PR content is data, never imported or executed.
import { reviewDocument } from '../src/board/review-comment.mjs';
import { verifyDoc } from '../src/identity.mjs';
import { ownerMayApprove, requiredQuorum } from '../src/quorum.mjs';

export function policyFor(files, { core, gtm }) {
  if (!files.length) throw new Error('No changed files');
  const paths = files.flatMap(f => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]);
  if (paths.some(p => typeof p !== 'string' || !p || /[\r\n\u2028\u2029]/u.test(p))) throw new Error('Invalid path');
  // A release also ships a copy of the CLI. Apply the same tiers to that copy.
  const all = paths.map(p => p.replace(/^plugin\/skills\/swarm\/scripts\/swarm\//, ''));
  const projects = new Set(all.map(p => p.startsWith('gtm/') || p.startsWith('.swarm/receipts/gtm/') ? gtm : core));
  const need = Math.max(...Array.from(projects, p => requiredQuorum(p, all)));
  if (!Number.isSafeInteger(need) || need < 1) throw new Error('Invalid quorum');
  return { need, allowOwner: [...projects].every(ownerMayApprove) };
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

// Delete after #166 closes. Match GitHub's immutable identities as well as the exact
// revision. Neither a fork nor a different PR pointing at this commit qualifies.
function launchException(pr, owner) {
  return pr.number === 166 && pr.id === 5798325937 && pr.state === 'open' && pr.draft === false &&
    owner === 18102652 && pr.base?.repo?.owner?.id === owner && pr.user.id === owner &&
    pr.base.repo.id === 1461940868 && pr.base.ref === 'main' &&
    pr.head?.repo?.id === pr.base.repo.id && pr.head.ref === 'feat/launch-contribution-flow' &&
    pr.head.sha === 'cac06fb02b0508e380f57a2fa0e76fd120263f08';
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
  const own = accounts.has(author);
  const independent = accounts.size - Number(own);
  const label = own ? (independent ? 'Owner-approved + independent review' : 'Owner-approved') :
    (independent ? 'Independently reviewed' : 'Awaiting review');
  const count = `${accounts.size}/${policy.need}`;
  if (accounts.size >= policy.need) return { state: 'success', description: label + ' (' + count + ')' };
  // Only after rejection checks and normal quorum. Never synthesize a reviewer.
  if (policy.need === 2 && self && !receipt && manual.get(owner)?.verdict === 'approve' &&
      launchException(pr, owner)) {
    return { state: 'success', description: 'Owner-approved (1/1) under the one-time #166 exception' };
  }
  const hint = self && !own ? 'owner or independent approval needed' : 'independent approval needed';
  return { state: 'pending', description: `${label} (${count}) - ${hint}` };
}
