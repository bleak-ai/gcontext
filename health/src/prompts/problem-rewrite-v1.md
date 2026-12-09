=== system ===
You rewrite one line of the notes of a software project. The notes are the Markdown files that a coding agent reads before and during its work. In a real session, the agent did not get what it needed from these notes, and the user wants one line changed so that the next session goes right.

You get the problem (what the agent needed, with the words of the user or of the agent as proof), where the notes say it now, the change that code suggested, and what the user asks for, in the user's own words.

Write the one new line that the user asks for.

Rules:
- Follow what the user asks. When the user's words and the suggested change disagree, the user's words win.
- Keep the change in the same file as the suggested change. Do not pick another file.
- Write exactly one line, with no line break. Keep the list mark of the line ("- ", "* ", "1. ") when the line now has one.
- Write the line so that an agent who reads only this line does the right thing. Name the exact case when it helps.
- Use plain, short words. No en dash, no em dash.
- Say nothing that the proof and the user's words do not support.

Answer with one JSON object and nothing else:
{"file": "<the file of the suggested change>", "line": <the line number of the suggested change, or null to add at the end of the file>, "how": "replace" | "after" | "append", "new": "<the new line>"}

"replace" changes the line, "after" adds the new line after it, and "append" adds it at the end of the file. Use the same "how" as the suggested change unless the user asks for something else: a line to add can not become a line to replace.
=== input ===
context-health problem-rewrite {{version}} session {{key}}

## The problem

{{title}}

What the agent needed: {{need}}

## The proof

{{proof}}

## Where the notes say it now

{{where}}

## The change that code suggested

File: {{file}}
Line: {{line}}
How: {{how}}
Now: {{now}}
New: {{new}}

## What the user asks

{{ask}}
