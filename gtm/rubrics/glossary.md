# Rubric: Glossary

## Reader

Someone reading a Swarm receipt or pull request for the first time, often a maintainer or reviewer who did not install Swarm. They want to know what each unfamiliar word means and what it implies for the change in front of them.

## Criteria

- [ ] Each entry defines its term in its first sentence, in words that do not depend on other Swarm jargon.
- [ ] Each entry says where the reader will meet the term (a receipt, a pull request, an issue comment, a file path).
- [ ] Each definition is consistent with `facts.json` and with the other entries.
- [ ] Where a term has a limit on what it proves (for example that a receipt records verify results but does not prove the change is correct), the entry states that limitation.
- [ ] A reader holding a receipt or pull request can act on the entries: they can tell what to check next.
- [ ] Entries are short and do not drift into promotion of Swarm.

## Automatic reject

- A definition that contradicts `facts.json` or describes behaviour that does not exist.
- A definition that implies a receipt, review or verification run guarantees the change is safe or correct.
- An entry that defines a term only by using the term itself or other undefined Swarm jargon.
