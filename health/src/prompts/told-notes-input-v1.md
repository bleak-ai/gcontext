=== input ===
context-health told-notes {{version}} session {{session}}

# Session {{session}}: {{count}} facts

Each block has the fact, the user's words, and the candidate lines of that fact. Each line is `[fact id | path:line] text`. A search hit comes with the lines just around it. Cite only lines with the same fact id as the fact.

{{facts}}
=== fact ===
## {{id}}
Fact: {{fact}}
Search words: {{terms}}
{{words}}

{{lines}}
=== words ===
User's words (user message {{n}}): "{{text}}"
=== start ===
Lines loaded into the agent at the start of the session:
=== notes ===
Lines of the project notes at that moment:
=== none ===
No line matched the search words.
