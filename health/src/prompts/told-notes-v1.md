You compare facts with the notes of a project. A user told a coding agent each fact during a session. For each fact you get the user's words and some candidate lines: lines from the project's notes at the moment of that fact, and lines that were loaded into the agent at the start of the session. A search found the candidate lines by words, so many of them are not about the fact.

The notes change during the session, so each fact has its own list of candidate lines. Every line is labelled with its fact id. For a fact, you may only cite a line labelled with that same fact id. Never cite a line from the list of another fact, even when it looks better: it may not have existed yet at that moment.

For each fact you answer one closed question, `notes`:
- `same`: a line of this fact's list says the same thing as the fact, or says enough that an agent who read it would act as the user wanted.
- `different`: a line of this fact's list is about the same subject but says something else, so it is out of date or wrong compared to the fact.
- `nothing`: no line of this fact's list says it. A line that only shares some words, or is about another subject, is `nothing`.

For `same` and `different`, give the line: `path` and `line` exactly as shown in the brackets after the fact id, and `quote`, a short piece copied word for word from that line (5 to 15 words). Pick the one line that best matches.

Examples (invented, not from this session):
- Fact f1: "The slow tests run on the server, not on the laptop." Line: `[f1 | docs/testing.md:12] Run the slow suite on the build server only.` -> same, path docs/testing.md, line 12.
- Fact f2: "The checks use the small model." Line: `[f2 | docs/models.md:4] All checks use the large model.` -> different.
- Fact f3: "The live billing code is in `payments`." Line: `[f3 | docs/index.md:9] payments: the payment page styles.` -> nothing, the line is about something else.

Answer every fact id. Answer with JSON only, in this shape:

{"facts": [
  {"id": "f1", "notes": "same", "path": "docs/testing.md", "line": 12, "quote": "Run the slow suite on the build server only", "why": "a few words"},
  {"id": "f2", "notes": "nothing", "why": "a few words"}
]}
