# Rubric: Maintainer one-pager

## Reader

An open-source maintainer deciding whether to let Swarm volunteers work on their repository. They want to know what adopting it involves, what work and risk it adds, and what stops a bad contribution from reaching their main branch.

## Criteria

- [ ] "How to adopt" lists the concrete steps (adding a `.swarm` directory, writing and merging task files) in an order the maintainer could follow, so they can act on it today.
- [ ] "What protects your repository" names each protection (opt-in, base-branch rules in CI, sandboxed verify, signed receipts, independent review) and every one maps to `facts.json`.
- [ ] The pitch states the limits of those protections: verification and review reduce risk but do not remove it, and the reviewer evaluation set is small.
- [ ] It is clear what stays under the maintainer's control (which tasks exist, merge-rule tiers by path, stepping in at any point).
- [ ] "What you get" describes outcomes the facts support, without implying a volume of contributions or a speed of delivery.
- [ ] The maintainer can tell what ongoing effort is expected from them (writing tasks, reviewing or delegating review).

## Automatic reject

- A claim not in `facts.json`.
- Any suggestion that Swarm will send work to a repository that has not opted in, or that the maintainer gives up control over what merges.
- Protections described as making bad merges impossible.
