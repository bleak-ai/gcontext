# What the fact index holds

`gcontext build <name>` reads the content files. The `index.md` guides give no facts.

- **By code** (`"factIndex": "code"`, the default): one entry for each line of information. A line counts when it is not blank, not a heading, not a code fence, and not a table separator. The fact and its exact text are the line without its list marker. The section is the `#` title of the file, then the heading path, for example `Leipzig trip > Hotel`. No model call runs.
- **By Claude** (`"factIndex": "claude"`, the old build, kept as the off switch): one model call for each changed part of the handbook writes one entry for each fact, with a sentence, the exact text, the section, and search words.

Then a small local model (run with `uv`) makes a vector for each entry from `file > section: line`. The vectors are local: nothing leaves the machine.

Why by code: the Claude build spent most of the time and tokens of a capture on the index, and an offline test found the same facts or more with the code entries. A change of `factIndex` makes the next build or capture build the whole index again in the new way.

## The files on disk

The state folder holds `fact-index/` (the entries and the vectors, and `updated.json`: the last update, by a build or by a capture, and its calls) and `builds/<time>/` (the progress of each call in `status.json`, the report in `build.json`). The report has the facts of each file, the files with no facts, the failed files and why, the calls, the time, and the tokens. `measures.md` of a capture has one line for the index check.

Code: `src/gateway/facts/`. Proofs: `e2e:code-index` (by code), `e2e:index` and `e2e:first-index` (the Claude build, with fixed answers).
