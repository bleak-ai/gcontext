# Updates of the fact index

The [fact index](index.md) follows the files of the handbook. A build or a capture reads a changed file again.

| When | What happens |
| --- | --- |
| A capture starts its proposal | Changed files are read again first. A line that did not change keeps the ID of its entry. |
| A folder guide changes | The next capture reads the files of its folder again. The guide itself has no entries. |
| Accept of a proposal | The index follows the written files by itself. |
| Accept after the handbook changed in other files | The index of the proposal comes first, then the update of a capture reads the other changed files: by code with no call, or with the calls of a Claude fact index for those files. |
| `rules.md` alone changes | Nothing. |

A build by code also reads again a file whose entries differ from its lines, for example a line that a proposal wrote. The Claude build saves each group of files when its call passes, so a failed call does not lose the others: run the build again to send only the missing calls. A file with no fact is fine, for example a template with placeholders.

## A failed or stopped update

A failed index update in a capture stops its proposal. Use **Retry capture** in the viewer, or `gcontext retry <name> <proposal>`: it uses the saved session and sends only the missing index calls, and then makes the proposal, so it makes model calls. A build whose process is gone shows Stopped, with Build again.
