// Release evidence lives in the reviewed project manifest, outside task write access.
// The checker validates an attestation. It does not fetch arbitrary URLs from a manifest.
import { isoDate } from './promise.mjs';

const text = s => typeof s === 'string' && s.trim() === s && s.length > 0 && s.length <= 300 && !/[\x00-\x1f\x7f]/.test(s);
const time = v => isoDate(v) && v.includes('T');
function https(value) {
  if (!text(value) || !/^https:\/\/[^/]/.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const u = new URL(value);
    return !u.username && !u.password;
  } catch { return false; }
}

export function deliveryProblem(spec) {
  const c = spec.delivery;
  if (c === undefined) return null;
  if (!text(c?.audience) || !text(c.evaluator) || !text(spec.benefit) || !https(c.url)) {
    return 'delivery needs an audience, benefit, evaluator and HTTPS destination';
  }
  if (!time(c.openedAt) || !time(c.targetAt) || Date.parse(c.targetAt) <= Date.parse(c.openedAt)) {
    return 'delivery needs an opening time and a later original target with time zones';
  }
  if (!Array.isArray(c.scenarios) || c.scenarios.length !== 3 || !c.scenarios.every(text) || new Set(c.scenarios).size !== 3) {
    return 'delivery needs three distinct acceptance scenarios';
  }
  if (c.withdrawn !== undefined && typeof c.withdrawn !== 'boolean') return 'delivery.withdrawn must be boolean';
  const v = c.verification;
  if (v === undefined) return null;
  if (!text(v?.build) || !https(v.evidence) || v.url !== c.url || v.evaluator !== c.evaluator ||
      !time(v.verifiedAt) || Date.parse(v.verifiedAt) < Date.parse(c.openedAt) ||
      (v.expiresAt !== undefined && (!time(v.expiresAt) || Date.parse(v.expiresAt) <= Date.parse(v.verifiedAt)))) {
    return 'verification needs one build, matching destination and evaluator, valid times and an HTTPS evidence link';
  }
  if (!Array.isArray(v.results) || v.results.length !== 3 || !c.scenarios.every(s =>
    v.results.some(r => r?.scenario === s && r.build === v.build && typeof r.passed === 'boolean'))) {
    return 'verification needs one result per scenario on the same build';
  }
  return null;
}

export function deliveryState(spec, milestone, now = new Date()) {
  if (!spec.delivery || deliveryProblem(spec)) return null;
  const { audience, scenarios, openedAt, targetAt, withdrawn, verification: v } = spec.delivery;
  const record = { audience, scenarios, openedAt, targetAt };
  if (withdrawn || (v?.expiresAt && Date.parse(v.expiresAt) <= +now)) return { ...record, state: 'withdrawn' };
  if (!milestone.complete || milestone.tasks.length !== spec.tasks.length || !v ||
      Date.parse(v.verifiedAt) > +now || !v.results.every(r => r.passed)) return { ...record, state: 'pending' };
  return { ...record, state: 'available', build: v.build, verifiedAt: v.verifiedAt, url: v.url,
    evidence: v.evidence, evaluator: v.evaluator, expiresAt: v.expiresAt ?? null,
    marginHours: (Date.parse(targetAt) - Date.parse(v.verifiedAt)) / 3600000 };
}

// Compared by the trusted base CLI during PR verification. Evidence can be
// added, renewed or withdrawn without rewriting the original acceptance bar.
export function changedContract(base, head) {
  const fixed = m => {
    const d = m?.delivery;
    return d && JSON.stringify([m.benefit, d.audience, d.evaluator, d.url, d.openedAt, d.targetAt, d.scenarios, m.tasks]);
  };
  for (const project of base) {
    const next = head.find(p => p.id === project.id);
    for (const m of project.milestones ?? []) {
      if (!m.delivery) continue;
      const candidate = next?.milestones?.find(item => item.id === m.id);
      if (fixed(candidate) !== fixed(m)) return `Preserve the original delivery contract for ${project.id}/${m.id}. Use a new milestone for a different outcome.`;
    }
  }
  return null;
}
