import { SITE } from './offers.mjs';

// Text and choices only. Permission, contact lookup and sending belong to the host.
export const INVITE_MAX_PEOPLE = 5;
export const INVITE_CHANNELS = ['email', 'slack', 'text', 'linkedin', 'other'];
const compact = (s, n) => Array.from(String(s || '').replace(/\p{C}/gu, ' ').trim().split(/\s+/).slice(0, 10).join(' ')).slice(0, n).join('').trim();
const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

export function inviteMessage({ name, channel = 'other', stats, briefing, site = SITE } = {}) {
  if (!INVITE_CHANNELS.includes(channel)) throw new RangeError('Choose one of ' + INVITE_CHANNELS.join(', '));
  const projects = briefing?.projects || [];
  const chosen = projects.find(p => p.chosen);
  const id = briefing?.next?.project || chosen?.id;
  const project = compact(briefing?.next?.projectName || chosen?.name, 44) || 'open source';
  const others = new Set(projects.filter(p => p.id && p.id !== id && count(p.openTasks)).map(p => p.id)).size;
  const merged = count(stats?.me?.tasks);
  const who = compact(name, 28);
  const hello = who ? 'Hi ' + who + ', ' : '';
  const progress = merged ? ' ' + merged + ' task' + (merged === 1 ? '' : 's') + ' merged so far.' : '';
  const options = others ? ' You can try it and ' + others + ' other open-source project' + (others === 1 ? '' : 's') + '.' : '';
  // Only the official site has the browser check, so only its invitation promises one.
  const official = site === SITE;
  const action = official ? ' Preview a task, or test it from your phone or browser with nothing to install: ' : ' Preview a task ';
  const body = hello + 'I’m using spare AI quota to help ' + project + ' with Swarm.' + progress + options + action + site;
  if (channel === 'email') return { subject: 'Want to try Swarm with me?', body };
  if (body.length <= 280) return { body };
  const short = hello + project + ' on Swarm.' + progress + options + (official ? ' Test it from your phone, nothing to install: ' : ' ') + site;
  if (short.length <= 280) return { body: short };
  const room = 279 - site.length;
  if (room < 1) throw new RangeError('The site link is too long for this channel.');
  return { body: short.slice(0, room).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + ' ' + site };
}

export function inviteFlow({ sources = [], scheduled = false, stats = null, briefing = null, site = SITE } = {}) {
  if (scheduled) return null;
  if (!Array.isArray(sources) || sources.some(s => typeof s !== 'string' || !s.trim())) throw new TypeError('Expected source names.');
  // Permission choices must stay distinguishable even when only a suffix differs.
  const choices = sources.map(label => ({ label }));
  const options = [{ label: "I'll name them" }, { label: 'Just give me the text' }];
  if (choices.length) options.unshift({ label: 'Suggest people for me' });
  const steps = [{ id: 'who', say: 'Who would you like to invite?', options }];
  if (choices.length) steps.push({ id: 'permission', say: 'Which sources may I check for suggestions?', options: [...choices, { label: 'None of these' }] });
  steps.push(
    { id: 'candidates', say: 'Which of these people would you like to invite?' },
    { id: 'draft', say: 'How does this message sound in your voice?' },
    { id: 'send', say: 'May I send or save this exact message to this person?' },
  );
  const limits = { maxPeople: INVITE_MAX_PEOPLE, readsBeforePermission: false, sendNeedsApproval: true, storesContacts: false, unattended: false };
  return { steps, limits, message: inviteMessage({ channel: 'other', stats, briefing, site }) };
}
