# What a proposal can do

| Operation | Effect |
| --- | --- |
| `update` | Change a line by its fact, or a text of a file. With empty text it removes a text that has no fact, such as a line of a guide. Not in the Write of `steps` and `shortlist`, which refuses empty text |
| `supersede` | Remove a line that is now false (two-calls only) |
| `add` | A new line after a fact, after a text, in a section, or at the end of a file |
| `new_file` | A new file |
| `remove_file` | Remove a whole file, also a guide other than the root one (two-calls only). The proposal shows the old text. At Accept the file goes, its facts leave the index, and a folder with no file left goes too. The maintainer: "remove file has to be for sure and operation!!" |

When a subject goes from the handbook, the prompt tells Claude to remove its files and the lines that link to them in the guides. Code refuses an operation on a line that `protect` in `settings.json` names, on an excluded path, and on a span that is not in the file once, and says why. The others still apply. The Write of `steps` and `shortlist` is stricter: one problem refuses the whole answer, see [modes/steps/write-checks.md](../modes/steps/write-checks.md).
