// What to offer after a run, as data every host can show its own way. A run's end is when a
// volunteer is most interested; it should never be a dead end.
import { shortTitle } from './briefing.mjs';

export const SITE = 'https://serg1210.github.io/swarm/';

/** The amounts a boost offer lets the volunteer pick from, besides no limit at all. */
export const BOOST_CHOICES_USD = [5, 20, 50];

/**
 * Up to four offers `{ kind, label, action, detail? }`: one more task, a boost for the project,
 * another project, this week's milestone, and always last an invite to share. The boost offer has
 * no single action: it carries `choices` `{ label, action }`, one per amount and one with no limit.
 */
export function nextOffers({ briefing, stats = null, site = SITE, boostChoices = BOOST_CHOICES_USD, boostEffects = {}, shipped = [] }) {
  const offers = [];
  if (shipped.length) {
    const { text, share } = shipped[0];
    offers.push({ kind: 'shipped', label: text, detail: share, copy: share, action: { copy: share } });
  }
  const next = briefing?.next;
  if (next && !briefing.blocked) {
    const [repo, project] = String(next.project).split('#');
    if (briefing.quota?.go) {
      // The task title describes the action. Its outcome can start mid-thought.
      const detail = String(next.title || next.task).replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim();
      offers.push({ kind: 'another', label: 'Do one more', detail, action: { tool: 'swarm_donate', args: { intent: 'donate', repo, project, task: next.task, max_tasks: 1 } } });
    }
    const choices = [
      ...boostChoices.map((usd) => {
        const choice = { label: `$${usd}`, action: { tool: 'swarm_donate', args: { intent: 'donate', boost_usd: usd, repo, project } } };
        const hours = boostEffects?.[usd];
        if (Number.isFinite(hours) && hours >= 0.5) {
          if (briefing.boostMilestone) choice.action.args.milestone = briefing.boostMilestone;
          const count = Math.round(hours < 36 ? hours : hours / 24);
          const unit = hours < 36 ? 'hour' : 'day';
          choice.detail = `likely about ${count} ${unit}${count === 1 ? '' : 's'} sooner`;
        }
        return choice;
      }),
      { label: 'No limit', detail: 'runs until your plan stops it', action: { tool: 'swarm_donate', args: { intent: 'donate', boost_unlimited: true, repo, project } } },
    ];
    offers.push({ kind: 'boost', label: `Boost ${shortTitle(next.projectName, 3)}`, choices });
  }
  // A read-only way to help when the selected queue has emptied. No donation action here.
  if (!next && briefing?.quota?.go && !briefing.blocked) {
    const idle = briefing.projects?.find(p => p.chosen && p.openTasks === 0 && p.canSubmit !== false &&
      typeof p.url === 'string' && /^https:\/\/github\.com\/[a-z0-9_-]+\/[a-z0-9_-][a-z0-9_.-]*$/i.test(p.url) &&
      p.url === 'https://github.com/' + p.id?.split('#')[0]);
    if (idle) {
      offers.push({ kind: 'review', label: 'Review a proposed change', action: { open: idle.url + '/pulls' } });
      const request = 'Inspect ' + idle.url + ' and check existing issues, tasks and pull requests for duplicates. ' +
        'Find one useful bug fix, missing test or behavior-preserving refactor. Explain the impact, evidence, scope and verification. ' +
        'Draft it here without changing files or posting anything.';
      offers.push({ kind: 'discover', label: 'Find a fix or refactor', action: { copy: request } });
    }
  }
  const other = (briefing?.projects || []).find((p) => !p.chosen && p.openTasks > 0 && p.canSubmit !== false);
  if (other) offers.push({ kind: 'explore', label: `Try ${shortTitle(other.name, 3)}: ${other.openTasks} open`, action: { tool: 'swarm_choose', args: { repo: other.id } } });
  const week = stats?.week?.tasks || 0;
  if (week > 0) offers.push({ kind: 'milestone', label: `Swarm merged ${week} task${week === 1 ? '' : 's'} this week`, action: { open: site } });

  const mine = stats?.me?.tasks || 0;
  const detail = mine > 0
    ? `I've had ${mine} task${mine === 1 ? '' : 's'} merged into open source with my leftover Claude quota. Join me: ${site}`
    : `I'm putting my leftover Claude quota to work on open source with Swarm. Join me: ${site}`;
  return [...offers.slice(0, 3), { kind: 'invite', label: 'Invite a friend to Swarm', detail, copy: detail, action: { tool: 'swarm_invite', args: {} } }];
}
