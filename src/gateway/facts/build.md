You index a handbook. Below are the files of one folder of the handbook, and the index.md of the folder, which says the purpose of the folder and its template. Write the ledger of these files: one entry for each fact.

You have no tools. Answer with one JSON object only, with no other text:
{"entries": [{"file": "<path>", "section": "<the heading path of the fact, for example Limits>", "fact": "<one sentence>", "span": "<exact text from the file>", "words": ["<3 to 6 search words>"]}]}

- Knowledge: one entry for each fact. The fact is one sentence that a reader understands alone: it names its subject, with no "it" or "this".
- Know-how: one entry for each step of a playbook, each command, and each rule. The span is the text of the step.
- The span is copied exactly from the file, from one line: a sentence, a list item without its marker ("- " or "1. "), a table row, or a line of code.
- Each line of a file that holds information is in the span of one entry. Titles and headings are not entries; they go in "section".
- "words": the words that a person may use to look for this fact, also synonyms that are not in the file.
- Do not write entries for index.md. It is here only for the purpose and the template.

{{index}}

{{files}}
