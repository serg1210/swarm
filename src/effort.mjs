// Median input plus output tokens in this repository's receipts on 2026-12-12.
export const DEFAULT_TOKENS = Object.freeze({ S: 113_000, M: 512_000, L: 1_380_000 });
const sizes = Object.keys(DEFAULT_TOKENS);
const sizeOrMedium = (size) => sizes.includes(size) ? size : 'M';
const positive = (n) => Number.isFinite(n) && n > 0;

/** Convert receipts to samples without retaining worker details. */
export function receiptSamples(receipts, sizeOf) {
  const samples = [];
  for (const { project, task, usage, ts } of receipts) {
    if (!usage) continue;
    const tokens = usage.inputTokens + usage.outputTokens;
    if (!positive(tokens)) continue;
    const size = sizeOrMedium(sizeOf(`${project}/${task}`));
    samples.push({ size, tokens, ts });
  }
  return samples;
}

export function tokensBySize(samples) {
  const bySize = { ...DEFAULT_TOKENS };
  for (const size of sizes) {
    const values = samples.filter((s) => s.size === size && positive(s.tokens))
      .map((s) => s.tokens).sort((a, b) => a - b);
    if (!values.length) continue;
    const mid = Math.floor(values.length / 2);
    bySize[size] = Math.round(values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2);
  }
  return bySize;
}

export function versionEffort(tasks, bySize) {
  return tasks.reduce((sum, t) => t.state === 'done' ? sum : sum + bySize[sizeOrMedium(t.size)], 0);
}

/** Include idle days in the denominator, and count samples in (start, now]. */
export function dailyTokens(samples, { now = new Date(), days = 14 } = {}) {
  if (!positive(days)) return 0;
  const end = new Date(now).getTime();
  const start = end - days * 86_400_000;
  let total = 0;
  for (const { ts, tokens } of samples) {
    const time = Date.parse(ts);
    if (time > start && time <= end && positive(tokens)) total += tokens;
  }
  return total / days;
}

/** Allow 50% extra time for uneven donations. */
export function effortHours(tokens, tokensPerDay) {
  if (tokens === 0) return 0;
  return positive(tokensPerDay) ? tokens / tokensPerDay * 24 * 1.5 : null;
}
