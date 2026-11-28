# The checks of Write

Write answers one JSON object: `operations` and `coverage`. Code refuses the whole answer, and changes nothing, when one of these fails:

- **Coverage.** Every passage `s1` to `sN` has an entry, each with an operation or an existing fact that already holds it, and each operation serves a passage. So no passage goes away in silence.
- **Targets.** Only the named files change. A new file goes in an allowed folder, or one level inside a new subfolder of it. A name that already exists, an `index.md`, a `_template.md`, a symbolic link, or a path outside the handbook is refused.
- **Updates.** An update names a fact that is current and unambiguous, or one complete checkbox, table row, or heading line. A heading becomes one heading line. A span must be in the file exactly once. No empty replacement. Two updates cannot overlap.
- **Additions.** One placement: after a fact, after an exact text, or at the end of a section whose heading is in the file once.
- **Rule IDs.** A rule ID at the start of a written line is removed, because the model copied them into the text.
- **Links.** A new Markdown link must point at a file that exists or that the answer makes.
- A folder with no existing target file needs a new file. A folder that has one permits a new file but does not require it.

Files that were a target and changed since the preparation refuse the answer.

Prompts: `src/gateway/steps/*.md`. Proofs: `e2e:steps-capture`.
