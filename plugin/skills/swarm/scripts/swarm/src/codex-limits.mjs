// Ask the installed Codex CLI about the signed-in account. No thread, model turn,
// reserve credits or session contents are needed for account/rateLimits/read.
import { spawn } from 'node:child_process';
import os from 'node:os';
import { normalizeCodexLimits } from './quota-codex.mjs';

function window(w) {
  if (w == null) return w; // Missing is distinct from an explicitly null companion.
  return { status: w.status, window_minutes: w.windowDurationMins, used_percent: w.usedPercent, resets_at: w.resetsAt };
}

export function accountQuota(result) {
  const buckets = result?.rateLimitsByLimitId;
  const limits = buckets == null ? result?.rateLimits : buckets.codex;
  if (!limits || (limits.limitId != null && limits.limitId !== 'codex')) return null;
  const states = [result, limits, limits.primary, limits.secondary].map(x => x?.status);
  if (states.includes('rejected') || result.ordinaryUsageAllowed === false || limits.spendControlReached === true ||
      limits.rateLimitReachedType != null || limits.individualLimit?.remainingPercent <= 0) {
    return { status: 'rejected', fiveHour: null, weekly: null };
  }
  if (states.some(s => s != null && s !== 'allowed')) return null;
  // A newer server can explicitly report unknown permission. Older versions lack the field.
  if ('ordinaryUsageAllowed' in result && result.ordinaryUsageAllowed !== true) return null;
  return normalizeCodexLimits({
    limit_id: buckets == null ? limits.limitId : 'codex', plan_type: limits.planType,
    primary: window(limits.primary), secondary: window(limits.secondary),
  });
}

export function readAccountQuota({ executable = 'codex', timeoutMs = 5000, legacyFallback = null } = {}) {
  return new Promise(resolve => {
    const child = spawn(executable, ['app-server'], {
      cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    });
    let pending = 1, input = '', bytes = 0;
    const timer = setTimeout(() => finish(null), timeoutMs);
    function finish(value) {
      if (!pending) return;
      pending = 0;
      clearTimeout(timer);
      child.stdin.destroy();
      child.stdout.destroy();
      child.kill('SIGKILL');
      resolve(value);
    }
    const send = message => child.stdin.write(JSON.stringify(message) + '\n');
    for (const stream of [child, child.stdin, child.stdout]) stream.on('error', () => finish(null));
    child.once('close', () => finish(null));
    child.stdout.setEncoding('utf8').on('data', chunk => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 128 * 1024) return finish(null);
      const lines = (input + chunk).split('\n');
      input = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        let reply;
        try { reply = JSON.parse(line); } catch { return finish(null); }
        if (reply?.id !== pending || reply.method) continue;
        // Only an explicit method-not-found permits the older rollout-only
        // behavior. Account errors, timeouts and invalid replies fail closed.
        const error = reply.error;
        const unsupported = error?.code === -32601 || (error?.code === -32600 &&
          typeof error.message === 'string' && error.message.startsWith('Invalid request: unknown variant `account/rateLimits/read`'));
        if (pending === 2 && unsupported && reply.result == null) return finish(legacyFallback);
        if (reply.error || !reply.result || typeof reply.result !== 'object') return finish(null);
        if (pending === 2) return finish(accountQuota(reply.result));
        pending = 2;
        send({ method: 'initialized' });
        send({ method: 'account/rateLimits/read', id: 2, params: {} });
      }
    });
    send({ method: 'initialize', id: 1, params: {
      clientInfo: { name: 'swarm', title: 'Swarm', version: '0.5.0' }, capabilities: { experimentalApi: false },
    } });
  });
}
