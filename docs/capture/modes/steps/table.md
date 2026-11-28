# The five steps of the steps mode

Jev answers questions with a fixed list of options and a probability for each. Code never uses a partial or unclear answer: it makes the thing pending, or fails.

| Step | What goes in | Who answers | What code does | Out |
| --- | --- | --- | --- | --- |
| Select (only `steps`) | Each part of the session, with the whole window as state, the rules, and the gcontext lines | Jev: keep, drop, or defer | A keep or drop under 0.3 confidence becomes defer. A deferred part is split into sentences and asked again. A part that cannot be split is pending. A part over the size limit is cut in windows | Kept, dropped, and pending parts |
| Search | The kept parts and the fact index | Code | Takes the close facts as in `two-calls`, then only the matched files | A smaller view of the handbook for each group |
| Compare | The kept parts and the view, with reduced guides | Jev: one overall answer (`no-change`, which gives no Write call, `update-existing`, `add-information`, `mixed`, `need-context`) and, for each file of the view, change, covered, unrelated, or need-context | When an answer needs context, it asks again with the full guides. If it still needs it, the group is pending | Which files need a change |
| Place | As Compare, and the folder guides | Jev: for each marked file, allow or omit, and for a new file, which folder. Not asked when Compare says `update-existing`: the files are the ones it marked | A folder that needs a new `## Folders` folder is made in the copy | The files and folders that Write may change |
| Write | The passages, the target files with the facts marked, the guides, the templates, the existing names, the rules | Claude, 1 call for each group | Checks on texts in memory: [the checks of Write](write-checks.md) | Operations and coverage |

A group is made as in `two-calls`: at most 12 passages and 150,000 characters of view. A later group sees the copy that an earlier one changed.

## Pending passages

A passage that Jev cannot decide is **pending**: a low-confidence choice that cannot be split, a Compare or Place that needs context, no destination, or too many folders for one question. A pending passage is not written. The capture shows it with its text and why, in the discards, in the proposal, and in the output of `gcontext capture`.
