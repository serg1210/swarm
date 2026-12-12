# Rubric: Launch fact sheet

## Reader

A person preparing to write a launch post, such as a Show HN, in their own words. They want verified facts, numbers and limitations they can quote or paraphrase with confidence, laid out so they can find each one quickly.

## Criteria

- [ ] Every item is a fact the writer can rely on: each maps to a claim in `facts.json` and does not overstate it.
- [ ] The sheet is written as notes and facts to draw on, not as a finished post ready to submit.
- [ ] "Known limitations" lists the real limits from `facts.json` (for example untested Cowork install, no quota reserve with Codex or in cloud sessions, bubblewrap setup on newer Ubuntu, the small reviewer evaluation set).
- [ ] "How verification works" lets a reader explain the sandbox, signed receipts, CI re-run and independent review without needing another document.
- [ ] Each fact is stated on its own so a writer can act on it, quoting or paraphrasing one item without dragging in the others.
- [ ] Evidence of use is described exactly as far as it goes, including what is still open and waiting for review.

## Automatic reject

- A claim or number not in `facts.json`.
- Copy written as a ready-to-post Hacker News submission or comment, since Hacker News asks that posts and comments are written by people.
- Known limitations omitted, softened into strengths, or hidden below unrelated material.
