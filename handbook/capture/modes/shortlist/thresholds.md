# Why the shortlist rules and numbers are like this

The [steps of the shortlist](steps.md) ask Jev question A (is it lasting?) and question B (which folder?), then pass 2 for each folder. The reasons:

- **Two questions, not one.** One question for "lasting" and "which folder" keeps too much: a folder option pulls the answer to "which folder", and a session with nothing to keep went from 0.15 to 0.80. So question A asks only keep or drop.
- **Per folder, not per session.** A long session has content for several folders. With one folder, most passages met a folder that was not theirs and were dropped.
- **A user answer has no subject alone** ("1. yes, just the chain of files the agent reads"). Questions A and B, pass 2, Compare, and Write get the agent message before it (at most 800 characters) as context, to understand it and not to judge it. Search uses only the words of the person.
- **Corrections may leave the chosen folder.** When Compare answers `update-existing`, a file it marks "change" in any folder passes. Without it, a file that said "not built" about a built part stayed wrong. New files stay in the chosen folder.
- **A folder of `## Folders` that does not exist** is made in the copy, so a new handbook can start. Write makes no `index.md`, so that folder has no guide until someone writes it.
- **An item found by two folders** goes to the first one.

Numbers: `SHORTLIST_TUNING` and the constants above it in `src/gateway/shortlist/run.ts`. The trial numbers are not copied here: run the bench.
