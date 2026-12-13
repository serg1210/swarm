/**
 * A timer the volunteer installs themselves: every hour it runs `swarm run --only-if-expiring`,
 * which does nothing unless the weekly window is about to reset. This module only builds text;
 * it never installs anything.
 */

export const LABEL = 'home.swarm.donate';

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Single-quoted for sh when needed; `%` escaped because cron turns a bare one into a newline. */
const shQuote = (s) => (/^[A-Za-z0-9_./=:,+%-]+$/.test(String(s)) ? String(s) : `'${String(s).replace(/'/g, `'\\''`)}'`).replace(/%/g, '\\%');

function positive(value, fallback, name) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} must be a positive number (got "${value}").`);
  return n;
}

/** A task count: only a missing value defaults; anything else must be a positive safe integer. */
function taskCount(value, fallback, name) {
  if (value === undefined) return fallback;
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  if (value === '' || !Number.isSafeInteger(n) || n <= 0) {
    throw new Error(`--${name} must be a positive whole number (got "${value}").`);
  }
  return n;
}

/**
 * @returns {{ kind: 'launchd' | 'cron', text: string, installHint: string }}
 * `envPath`, when given, becomes the timer's PATH so it finds git, gh and the agent CLI:
 * launchd and cron both start jobs with a bare PATH.
 */
export function scheduleSnippet({ platform, nodePath, binPath, hours, maxTasks, envPath } = {}) {
  if (!nodePath || !binPath) throw new Error('scheduleSnippet needs nodePath and binPath');
  const h = positive(hours, 12, 'hours');
  if (h > 168) throw new Error(`--hours must be at most 168 (got "${hours}").`);
  const m = taskCount(maxTasks, 1, 'max-tasks');
  const args = [nodePath, binPath, 'run', '--only-if-expiring', String(h), '--max-tasks', String(m)];

  if (platform === 'darwin') {
    const file = `~/Library/LaunchAgents/${LABEL}.plist`;
    const env = envPath
      ? `  <key>EnvironmentVariables</key>\n  <dict>\n    <key>PATH</key>\n    <string>${xml(envPath)}</string>\n  </dict>\n`
      : '';
    const text = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${xml(a)}</string>`).join('\n')}
  </array>
${env}  <key>StartInterval</key>
  <integer>3600</integer>
  <key>RunAtLoad</key>
  <false/>
</dict>
</plist>
`;
    return { kind: 'launchd', text, installHint: `Save this as ${file}, then run: launchctl load ${file}` };
  }

  const env = envPath ? `PATH=${shQuote(envPath)} ` : '';
  const text = `17 * * * * ${env}${args.map(shQuote).join(' ')}\n`;
  return { kind: 'cron', text, installHint: 'Run `crontab -e` and add this line. It runs at minute 17 of every hour.' };
}
