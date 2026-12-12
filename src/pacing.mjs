// How much of a volunteer's quota is really spare. A flat reserve ignores two things that decide
// it: how fast this person uses their plan, and how long until the window resets. Project the use
// still to come from the pace so far (never slower than a prior pace, since a quiet start says
// little), add a safety factor, and spend only what is left after that and a small margin. Early
// in a window that is little; close to a reset it is most of what is unused, which is exactly the
// quota that would otherwise lapse. The flat reserve stays as a floor.
export const WINDOW_HOURS = { weekly: 168, fiveHour: 5 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/**
 * For each window with a known utilization and reset time: `{ used, projected, fraction, resetsInHours }`.
 * `fraction` overall is the smallest window fraction; `limiting` names that window.
 */
export function paceAllowance(rateLimit, { now = new Date(), reserve = 0.1, safety = 1.25, prior = 0.7, margin = 0.05 } = {}) {
  const byWindow = {};
  let fraction = null, limiting = null;
  for (const name of ['weekly', 'fiveHour']) {
    const w = rateLimit?.[name];
    if (!w || typeof w.utilization !== 'number' || !Number.isFinite(w.utilization)) continue;
    const reset = Date.parse(w.resetsAt);
    if (!Number.isFinite(reset)) continue;
    const L = WINDOW_HOURS[name];
    const u = clamp(w.utilization, 0, 1);
    const r = clamp((reset - new Date(now).getTime()) / 3_600_000, 0, L);
    const e = L - r;
    const rate = Math.max(u / Math.max(e, L / 7), prior / L);
    const projected = Math.min(1, u + rate * r * safety);
    const f = clamp(Math.min(1 - projected - margin, 1 - u - reserve), 0, 1);
    byWindow[name] = { used: u, projected, fraction: f, resetsInHours: r };
    if (fraction === null || f < fraction) { fraction = f; limiting = name; }
  }
  return { known: fraction !== null, fraction, limiting, byWindow };
}
