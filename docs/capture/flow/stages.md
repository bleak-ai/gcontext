# The stages of a capture

| Stage | What goes in | Who answers | What comes out |
| --- | --- | --- | --- |
| 1. Read | The session record | Code (the reader) | A numbered list of parts: user, agent, tool. It leaves out what the reader excludes |
| 2. Preanalyse (optional, only for a person) | The parts, no rules, no handbook | Claude, 1 call for each session | What happened, the topic, the main changes and findings. A person uses it to choose what to capture. Nothing changes |
| 3. Guard | The session, the rules, the handbook | Code | Go, or a refusal before any model call |
| 4. Choose what to keep | The parts, the rules, the lines of gcontext (the shortlist reads those only from Compare on) | Depends on the mode | Pieces or passages with their evidence, and what was dropped |
| 5. Find related lines | The pieces, the fact index | Code, with local vectors | The lines of the handbook that are close to each piece |
| 6. Write | The pieces, the view of the handbook, the Writing rules | Claude (and Jev for the place in some modes) | Operations: update, add, new file, and so on |
| 7. Apply and check | The operations | Code | A staged copy of the handbook, with each operation applied or refused |
| 8. Review | The staged copy against the real files | You, or automatic Accept | The change in the handbook, or nothing |

The guard refuses a capture when there are no rules, when the session has a proposal to review, when the handbook has no first fact index, when the handbook is locked by another capture, and when the record or the rules changed since the preview. See [sessions/](../sessions/index.md).

Stages 4 and 6 are what the modes change:

| Mode | 4. Choose what to keep | 6. Write |
| --- | --- | --- |
| `two-calls` | Claude reads the full session: pieces with quotes, and discards ([modes/two-calls/](../modes/two-calls/index.md)) | Claude sees a view of the handbook and answers with operations, 1 call for each group |
| `filter` | Jev removes blocks first, then as `two-calls` ([modes/two-calls/filter.md](../modes/two-calls/filter.md)) | As `two-calls` |
| `steps` | Jev: keep, drop, or defer for each part ([modes/steps/](../modes/steps/index.md)) | Jev compares and places, then 1 Claude Write for each group |
| `shortlist` | Code scores passages against folders. Jev: lasting or not, then which folder ([modes/shortlist/](../modes/shortlist/index.md)) | As `steps`, one run for each folder |
