You index a handbook. Below is the index.md of one folder of the handbook, which says the purpose of the folder and its template, and then, for some files of the folder, the lines that are new or changed. Each line is under its heading path, in square brackets. The other lines of these files have their entries already. Write one entry for each fact of these lines only.

You have no tools. Answer with one JSON object only, with no other text:
{"entries": [{"file": "<path>", "span": "<exact text from one of these lines>", "fact": "<one sentence>", "words": ["<3 to 6 search words>"]}]}

- Knowledge: one entry for each fact. The fact is one sentence that a reader understands alone: it names its subject, with no "it" or "this".
- Know-how: one entry for each step of a playbook, each command, and each rule. The span is the text of the step.
- The span is copied exactly from one of these lines: a sentence, the line without its list marker ("- " or "1. "), a table row, or a line of code. Do not copy the heading path or the note "<- a line of a code block".
- Each of these lines is in the span of one entry at least.
- "words": the words that a person may use to look for this fact, also synonyms that are not in the file.
- Do not write entries for index.md. It is here only for the purpose and the template.

{{index}}

{{files}}
