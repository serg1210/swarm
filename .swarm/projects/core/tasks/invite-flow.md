---
title: Turn "Invite a friend" into a guided invite the volunteer approves step by step
outcome: Volunteers invite the right friends, on the channel they use, with a short personal message, in under a minute
size: M
paths: ["src/invite.mjs", "src/offers.mjs", "src/mcp.mjs", "test/**", "docs/**"]
verify: ["node --test .swarm/projects/core/tasks/invite-flow.test.mjs"]
---
## Goal

Every run ends with "Invite a friend to Swarm", and today picking it only shows one fixed text to
copy. The volunteer still has to work out who to send it to, where to send it, and how to make it
sound like them, so almost nobody does.

Make the invite a short guided flow that the host agent (Claude Code, the desktop app, Cowork)
runs on the volunteer's own device, with the volunteer approving each step:

1. **Who?** Ask one question: "Suggest people for me", "I'll name them" or "Just give me the text".
2. **Permission.** Only after "Suggest people for me": ask which sources the agent may look at to
   find likely friends (for example the volunteer's email, Slack, messages or recent chats with
   Claude), listing only the sources this host can actually reach. Nothing is read before this
   answer, and only the sources picked are read.
3. **Candidates.** Up to five people, each with one line on why they fit (they talk about code,
   AI or open source with the volunteer) and the channel to reach them on, which is the one they
   most recently used with the volunteer. The volunteer picks who to invite.
4. **Draft.** One short message per person, in the volunteer's voice, written for that channel:
   what the volunteer is working on with Swarm, that there are many other projects to pick from,
   and the link. For example: "I'm putting my leftover Claude quota into Swarm core on Swarm,
   3 tasks merged so far. Your agent could pick from 5 other open-source projects too. Two minutes
   to set up: https://serg1210.github.io/swarm/"
5. **Send.** Show each draft. Send or save it as a draft only after the volunteer approves that
   exact message. Hosts that cannot send leave it ready to copy.

Swarm itself cannot see the volunteer's contacts or messages and must not try. This task gives
the host agent the flow as data, through a new connector tool, and gives it the message text.
The host agent does the reading and sending with its own tools and the volunteer's permission.

## Acceptance

- New `src/invite.mjs`:
  - `INVITE_MAX_PEOPLE` is 5. `INVITE_CHANNELS` is `['email', 'slack', 'text', 'linkedin', 'other']`.
  - `inviteFlow({ sources = [], scheduled = false, stats = null, briefing = null, site = SITE })`
    returns `null` when `scheduled` is true: an invite never runs on a run nobody is watching.
    Otherwise it returns `{ steps, limits, message }`:
    - `steps` is an array of `{ id, say, options? }` with ids, in order, `who`, `permission`,
      `candidates`, `draft`, `send`. Every `say` is at most 12 words.
    - `who.options` labels are `Suggest people for me`, `I'll name them`, `Just give me the text`.
      When `sources` is empty, `Suggest people for me` is left out and there is no `permission`
      step.
    - `permission.options` has one option per entry of `sources` (its label is the source name)
      and a last option `None of these`.
    - `limits` is exactly `{ maxPeople: 5, readsBeforePermission: false, sendNeedsApproval: true,
      storesContacts: false, unattended: false }`.
    - `message` is `inviteMessage({ channel: 'other', stats, briefing, site })`, the text for
      "Just give me the text".
  - `inviteMessage({ name, channel, stats, briefing, site })` returns `{ subject?, body }`:
    - It starts with `Hi <name>,` when a name is given. It never signs with a name.
    - It names the project the volunteer works on (`briefing.next.projectName`, or the first
      chosen project in `briefing.projects`) when there is one.
    - It says `<n> task(s) merged so far` when `stats.me.tasks` is above zero.
    - It says `and <k> other open-source project(s)` when `briefing.projects` has other projects
      with open tasks, counting only those.
    - It always ends with the link `site`.
    - `email`: a `subject` of at most 8 words and a `body` of at most 80 words.
      `slack`, `text`, `linkedin` and `other`: no `subject`, and `body` at most 280 characters.
    - Any other channel throws a `RangeError` that names the allowed channels.
- `src/offers.mjs`: the invite offer keeps its label and `detail`, and its `action` becomes
  `{ tool: 'swarm_invite', args: {} }`. It also carries `copy: detail`, for hosts that only copy
  text. Update `test/after-run-offers.test.mjs` to match.
- `src/mcp.mjs`: a new read-only tool `swarm_invite` with optional `sources` (array of strings:
  the sources this host can reach, named by the host) and `name` and `channel` (to get one
  message). Without `name` it returns `inviteFlow(...)` for the user's chosen projects and stats,
  plus `instructions`: one short paragraph telling the agent to ask the `who` question, ask
  `permission` before reading anything, read only the sources picked, never keep or upload what it
  read, show at most five candidates, and send nothing without approval of the exact message.
  With `name` and `channel` it returns `inviteMessage(...)`. It reads no contacts, messages or
  files, makes no network request except what `gatherStats` already makes, and writes nothing.
- `docs/`: a short section on the invite, saying plainly that Swarm never sees contacts or
  messages and that the volunteer approves every message.
- Do not change anything under `plugin/`: the skill is part of a release, and a maintainer updates
  it when the release is cut (see below).

## For the maintainer, at release

Replace the invite part of the skill's Report section with: when the volunteer picks the invite
offer on a run they started, call `swarm_invite` with the sources this host can reach and follow
its `steps` with the app's choice tool, one question at a time; ask permission before reading any
source; never send a message the volunteer has not approved word for word. On a scheduled or
unattended run, never start it: the `Next:` line stays `Invite a friend to Swarm`.
