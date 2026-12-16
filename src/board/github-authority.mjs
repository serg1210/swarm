// Experimental, maintainer-side only. Nothing here treats a worker's PR or comment
// as permission to change a ref. See docs/GITHUB-AUTHORITY.md for required controls.
import { randomUUID } from 'node:crypto';
import { canonicalJson, sha256 } from '../util.mjs';
import { signDoc, verifyDoc } from '../identity.mjs';
import { checkSubmission } from '../receipt.mjs';

const digest = doc => sha256(canonicalJson(doc));
const positive = n => Number.isSafeInteger(n) && n > 0;
const hex = (s,n) => typeof s === 'string' && s.length === n && /^[0-9a-f]+$/.test(s);
const requireThat = (ok, reason) => { if (!ok) throw Error('Authority: ' + reason); };

// Attach to an existing signed receipt without modifying receipt v1. The grant
// commit is the unique attempt token. Epoch alone is never sufficient.
export function publication(grant, receipt, pr, head, identity) {
  return signDoc({ kind:'publication-v1', grant, receipt:digest(receipt), pr, head }, identity);
}

function verifyCandidate(grant, { receipt, envelope, pr, head }) {
  requireThat(positive(pr) && hex(head,40) && verifyDoc(receipt).ok && verifyDoc(envelope).ok, 'invalid evidence');
  requireThat(receipt.v === 1 && receipt.kind === 'receipt' && receipt.base === grant.base &&
    receipt.project + '/' + receipt.task === grant.key.task &&
    receipt.authority?.attempt === grant.attempt && receipt.authority.epoch === grant.epoch &&
    receipt.authority.repoId === grant.key.repoId && receipt.authority.contract === grant.contract &&
    receipt.signer.publicKey === grant.worker && envelope.signer.publicKey === grant.worker &&
    envelope.kind === 'publication-v1' && envelope.grant === grant.attempt &&
    envelope.receipt === digest(receipt) && envelope.pr === pr && envelope.head === head, 'candidate mismatch');
}

// api has GitHubBoard.api's signature. Bind it to a trusted maintainer credential
// for transitions, or a read-only base-side credential for verification.
export function githubAuthority({ api, repoId, task, genesis, clock = Date.now }) {
  requireThat(positive(repoId) && typeof task === 'string' &&
    /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(task) && hex(genesis,40), 'invalid configuration');
  const key = { repoId, task };
  const root = 'repositories/' + repoId + '/git/';
  const ref = 'heads/swarm-authority-v1/' + task;
  async function read() {
    const tip = await api('GET',root+'ref/'+ref);
    const sha = tip?.object?.sha;
    requireThat(tip?.ref === 'refs/'+ref && tip.object.type === 'commit' && hex(sha,40), 'invalid ref');
    return history(sha, 0);
  }

  // The reader must also reject a valid-looking orphan state, a changed tree
  // or a history rewrite that skips a required transition. Bound read costs.
  async function history(sha, depth) {
    requireThat(hex(sha,40) && depth <= 32, 'untrusted or excessive history');
    const commit = await api('GET',root+'commits/'+sha);
    const tree = commit?.tree?.sha;
    requireThat(commit?.sha === sha && hex(tree,40), 'invalid commit');
    if (sha === genesis) return { sha, tree, transitions:0, record:{ epoch:0, phase:'free' } };
    const record = JSON.parse(commit.message);
    requireThat(record?.v === 1 && digest(record.key) === digest(key) && positive(record.epoch) &&
      ['free','claimed','published'].includes(record.phase) && commit.parents?.length === 1 &&
      record.parent === commit.parents[0].sha, 'invalid authority state');
    const prior = await history(record.parent, depth+1);
    requireThat(tree === prior.tree, 'authority tree changed');
    const previous = prior.record;
    if (record.phase === 'claimed') {
      requireThat(previous.phase === 'free' && record.epoch === previous.epoch+1 &&
        typeof record.nonce === 'string' && record.nonce.length === 36, 'invalid claim transition');
    } else {
      requireThat(previous.phase === 'claimed' && record.epoch === previous.epoch, 'invalid terminal transition');
    }
    if (record.phase !== 'free') {
      requireThat(hex(record.base,40) && hex(record.contract,64) && positive(record.expires) &&
        typeof record.worker === 'string' && record.worker.length > 0, 'invalid grant');
    }
    if (record.phase === 'published') {
      requireThat(record.attempt === record.parent && hex(record.proof,64) &&
        ['worker','base','contract','expires','nonce'].every(k => record[k] === previous[k]), 'invalid publication');
    }
    return { sha, tree, record, transitions:prior.transitions+1 };
  }

  async function append(old, next) {
    requireThat(old.transitions < (next.phase === 'claimed' ? 31 : 32), 'checkpoint required');
    const record = { ...next, v:1, key, parent:old.sha };
    const {sha} = await api('POST',root+'commits',{
      parents:[old.sha], tree:old.tree, message:canonicalJson(record),
    });
    requireThat(hex(sha,40), 'invalid new commit');
    // This child has exactly one parent. A concurrent sibling cannot be
    // fast-forwarded over it. Never retry against a new tip without a decision.
    if (record.phase !== 'free') requireThat(clock() < record.expires, 'expired');
    try {
      await api('PATCH',root+'refs/'+ref,{sha,force:false});
    } catch (error) {
      if ((await read()).sha !== sha) throw error;
    }
    const actual = await read();
    requireThat(actual.sha === sha, 'superseded');
    return actual;
  }

  async function claim({ expected, worker, base, contract, expires }) {
    const old = await read();
    requireThat(expected === old.sha && old.record.phase === 'free', 'not available');
    requireThat(hex(base,40) && hex(contract,64) && positive(expires) && clock() < expires &&
      typeof worker === 'string' && /^[A-Za-z0-9+/]{59}=$/.test(worker) &&
      positive(old.record.epoch+1), 'invalid grant inputs');
    return append(old,{phase:'claimed',nonce:randomUUID(),epoch:old.record.epoch+1,worker,base,contract,expires});
  }

  async function revoke(attempt) {
    const old = await read();
    requireThat(attempt === old.sha && old.record.phase === 'claimed', 'stale revocation');
    return append(old,{phase:'free',epoch:old.record.epoch});
  }

  async function publish(candidate) {
    const old = await read();
    const {record} = old;
    if (record.phase === 'published') {
      verifyCandidate(record,candidate);
      requireThat(record.proof === digest(candidate.envelope), 'different publication');
      return old;
    }
    requireThat(record.phase === 'claimed' && clock() < record.expires, 'inactive grant');
    const next = {...record,phase:'published',attempt:old.sha};
    verifyCandidate(next,candidate);
    return append(old,{...next,proof:digest(candidate.envelope)});
  }

  // Call on the base side with trusted event coordinates and policy. Never take
  // projects, expected PR number, base, head or contract digest from a PR body.
  async function gate({ cwd, base, head, projects, contract, pr, envelope }) {
    const {record} = await read();
    requireThat(record.phase === 'published' && record.contract === contract && record.base === base &&
      record.proof === digest(envelope), 'no matching authority evidence');
    const checked = await checkSubmission(cwd,{base,head,projects});
    requireThat(checked.ok, 'invalid submission structure');
    verifyCandidate(record,{receipt:checked.receipt,pr,head,envelope});
    return checked;
  }
  return { read, claim, revoke, publish, gate };
}
