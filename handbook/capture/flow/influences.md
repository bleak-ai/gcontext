# What decides the result of a capture

The stages are in [stages.md](stages.md).

| What | Where | Acts on |
| --- | --- | --- |
| What a session adds and drops | `rules.md`: Keep, Drop, Folders ([handbook/rules/](../../handbook/rules/index.md)) | Stage 4 |
| What the user asked to save in the session | The session. In `two-calls` and `filter` it is a piece even when no Keep line fits. A Drop line still wins, so the rules of the setup person hold. Why: the agent of a local handbook does not write during a session, so a "save this" reaches the handbook only through the capture | Stage 4 |
| What no handbook keeps | [The lines of gcontext](../../handbook/rules/gcontext-lines.md) | Stage 4 |
| How and where the proposal writes | `rules.md`: Writing. The `index.md` guides and templates of the folders ([handbook/guides/](../../handbook/guides/index.md)) | Stage 6 |
| Which line kinds need a person's words | `evidence` in `settings.json` | The check after stage 4 |
| One call for all pieces or one for each | `grouped` in `settings.json` | Stage 6 of `two-calls` |
| The frame: the answer format, the kinds of piece, the quotes | The prompts in the code | Every handbook |

Your part is `rules.md`, `settings.json`, and the guides. The prompts in the code are the same for every handbook.
