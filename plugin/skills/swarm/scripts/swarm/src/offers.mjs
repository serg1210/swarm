// What to offer after a run, as data every host can show its own way. A run's end is when a
// volunteer is most interested; it should never be a dead end.
import { shortTitle } from './briefing.mjs';

export const SITE = 'https://serg1210.github.io/swarm/';

/**
 * Up to four offers `{ kind, label, action, detail? }`: one more task, a boost for the project,
 * another project, this week's milestone, and always last an invite to share.
 */
export function nextOffers({ briefing, stats = null, site = SITE, boostUsd = 5 }) {
  const offers = [];
  const next = briefing?.next;
  if (briefing?.quota?.go && next) {
    offers.push({ kind: 'another', label: `Do one more: ${shortTitle(next.outcome || next.title, 3)}`, action: { tool: 'swarm_donate', args: { task: next.task, max_tasks: 1 } } });
  }
  if (next) {
    const [repo, project] = String(next.project).split('#');
    offers.push({ kind: 'boost', label: `Put $${boostUsd} on ${shortTitle(next.projectName, 3)}`, action: { tool: 'swarm_donate', args: { boost_usd: boostUsd, repo, project } } });
  }
  const other = (briefing?.projects || []).find((p) => !p.chosen && p.openTasks > 0 && p.canSubmit !== false);
  if (other) offers.push({ kind: 'explore', label: `Try ${shortTitle(other.name, 3)}: ${other.openTasks} open`, action: { tool: 'swarm_choose', args: { repo: other.id } } });
  const week = stats?.week?.tasks || 0;
  if (week > 0) offers.push({ kind: 'milestone', label: `Swarm merged ${week} task${week === 1 ? '' : 's'} this week`, action: { open: site } });

  const mine = stats?.me?.tasks || 0;
  const detail = mine > 0
    ? `I've had ${mine} task${mine === 1 ? '' : 's'} merged into open source with my leftover Claude quota. Join me: ${site}`
    : `I'm putting my leftover Claude quota to work on open source with Swarm. Join me: ${site}`;
  return [...offers.slice(0, 3), { kind: 'invite', label: 'Invite a friend to Swarm', detail, action: { copy: detail } }];
}
