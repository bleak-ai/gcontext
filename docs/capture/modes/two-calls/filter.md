# The filter mode: a Jev filter in front of two-calls

With `"capture": "filter"`, a Jev filter runs before [the extraction](extraction.md):

1. Code splits the session (no tool parts) into blocks: paragraphs, list items, table rows with their header, and code blocks with their lead line. Text that the person typed stays whole and is not asked. A pasted block in it is asked. Exact repeats keep the last one.
2. Jev answers keep, drop, or defer for each other block. A block stays when its keep probability is 0.3 or more. A request holds at most 8,000 estimated tokens and 32 questions.
3. The extraction gets the messages of the person and the kept blocks, with a note that a filter removed the rest. The [groups](groups.md) and the [proposal call](proposal-call.md) are the same as in `two-calls`.
4. The quotes are still checked against the **full** session. A quote that exists only in the filtered text (a bracket heading line, joined lines) is refused.

If Jev fails, the extraction gets the full session and the capture says why. The capture folder holds `filter/blocks.json`, `filter/source.json`, and `filter/summary.json`.
