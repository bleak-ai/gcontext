# The steps of the shortlist

| # | Step | Who | What happens |
| --- | --- | --- | --- |
| 0 | Automated run | Code | A session that runs through `claude -p` from a script stops with no call ("automated run"). A session that a person continued through an SDK client does not count as automated. The `claude-code` reader sets the mark |
| 1 | Passages | Code | A user message is one passage. An agent message is split into blocks: paragraphs, list items, table rows with their header, code blocks with their lead line. Command texts and interrupt lines are left out. Exact repeats keep the last one |
| 2 | Score | Code, local vectors | Each passage against each folder, to depth 2 ([the score](score.md)) |
| 3 | Gate | Code | No passage reaches 0.54 for any folder: the capture stops ("nothing scored over the threshold"). Else the 25 best passages go on, also those under 0.54. The line guards mostly agent text: a full user message usually passes it |
| 4 | Question A | Jev | For each of the 25: is it lasting, against every rule together? Kept at 0.7 or more |
| 5 | Question B | Jev | Only for the kept ones: which folder of `## Folders`, or none? The top folder needs 0.5 or more. Less, or none, drops the passage |
| 6 | Evidence | Jev | Later results that belong to a kept item ("later evidence") get their own folder by question B |
| 7 | Pass 2 | Jev | For each folder with kept passages: is the folder right, or none? And for each item: `adds-fact`, `supports`, `replaced`, `idea-not-done`, `repeat`, or `out-of-scope`. An `adds-fact` over 0.5 goes on. A group of repeats with no `adds-fact` keeps its last item |
| 8 | Compare, Place, Write | Jev, then Claude | As in [steps/](../steps/index.md), one run for each folder, in the order of `## Folders`, on one staged copy. A later folder sees what an earlier one changed |

With no `## Folders`, steps 4 to 6 are one Jev question, keep or drop, for the folder with the best score, and its 25 best passages. Pass 2 then chooses that folder, one of the two next best, or none for the whole session.

A capture stops with no Claude call when nothing reaches the line, Jev keeps nothing, or no folder fits. After that, Compare can answer `no-change` or leave all pending, and then there is no Write call. The result says why, and it counts as done: the messages are captured and the row says no change. A Jev failure stops with an error, and the session stays new.
