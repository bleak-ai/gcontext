# How it works

## The handbook

The root guide is `handbook/index.md`. Each folder has a guide that describes its files. During setup your agent writes pages and records where each document went. gcontext makes exact copies in references and lists sentences with no clear match in the pages. Existing files keep their original bytes.

## A session starts

The login helper uses the registered project folder to find the handbook. Both agents receive its start instructions. When finished sessions have contributed something new, the next chat gets the saved results in a numbered list.

## A session ends

Claude Code and Codex send a session end. The helper reads the matching session record and uses the same agent's login for capture. A resumed chat can contribute its new messages after the next end. A chat with no recorded end stays pending.

The capture applies the Keep and Drop lines of the rules. It compares what the session says with current pages. New or changed project memory can contribute too. If a note conflicts with current guidance, the handbook keeps the earlier text and shows the passages in references for a decision.

## You look at it

Open Sessions with `/gcontext` in Claude Code or `$gcontext` in Codex. Select a session to see its source and the changed files. The address at the end of each session start line opens its detail. The command `gcontext undo` restores the affected files when they still match the change.

[Advanced capture details](advanced/how-it-works.md) explain how gcontext chooses and writes information.
