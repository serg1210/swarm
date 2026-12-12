---
title: Invite people who only have a phone
outcome: A friend can tell from the invitation that no install is needed to test Swarm
feature: First contribution
size: S
starterHours: 24
paths: ["src/invite.mjs", "test/phone-invite.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/phone-invite.test.mjs"]
---
## Goal

People without AI subscriptions should know they can help. Make this clear in the default host invitation.

## Acceptance

- For the official Swarm site, mention a phone or browser check without installation in inviteMessage for all channels. Preserve the optional project name, actual progress and final link.
- Respect the 280 character limit outside email and keep existing short fallbacks for unusually long inputs. Do not promise phone testing at custom sites.
- Keep sending and contact permissions unchanged. Also run the protected invite-flow tests.
- Cover the change in `test/phone-invite.test.mjs`. Keep the existing suite green.
