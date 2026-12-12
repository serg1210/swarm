# Rubric: Newsletter blurb

## Reader

A newsletter editor who wants a paragraph they can paste in unchanged, and then the newsletter's developer readers, who skim it in a few seconds. The readers want to know what Swarm is, whether it is relevant to them, and where to look next.

## Criteria

- [ ] The first sentence says what Swarm does in plain words, without needing the rest of the paragraph.
- [ ] The paragraph reads correctly with no surrounding context: no "as mentioned", no references to headings, images or other assets.
- [ ] It is written in the third person, so an editor can publish it under their own newsletter without rewording.
- [ ] Every factual statement matches a claim in `facts.json` in meaning, not just in wording.
- [ ] It states at least one real limitation or condition (for example that volunteers pay for their own plans, or that only opted-in repositories receive work) rather than presenting Swarm as costless or universal.
- [ ] A reader can act on it: it names one concrete next step (install the plugin, or a maintainer adding a `.swarm` directory) and that step is accurate.

## Automatic reject

- A claim, number or capability that is not supported by `facts.json`.
- Wording that implies volunteers' quota or tokens are shared, sold or given away by Swarm itself.
- Copy addressed to the editor ("please include this") instead of to the newsletter's readers, so it cannot be pasted unchanged.
