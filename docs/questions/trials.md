# Trials

All trials are on bjjgym (the "Docs organized by task" version, 194 files, 10 analysed sessions), with Opus as the generator. Every trial folder is under `out/bjjgym-813b6b/map-versions/question-trials/`, which git ignores. Each folder holds `trial.json` (input, questions, checks, cost and the marks) and `questions.md`.

The marks are by Claude, because 27 detailed questions are too many for a person to mark. A subagent checked each reference answer against the live bjjgym repository and its code.

## Generator runs

| Run | Folder | What changed | Questions | Essential / fine / useless | "Can I...?" | From an overview | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `2026-11-29T13-57-15-408Z` | First instruction | 27 | 16 / 11 / 0 | 19 | 2 | $1.84 |
| 2 | `2026-11-29T14-43-25-154Z` | Instruction asks for coverage of the work, how questions, at most half "Can I" | 27 | 19 / 8 / 0 | 14 | 3 | $1.91 |
| 3 | `2026-11-29T14-58-04-819Z` | Code checks of the set, repair run, overview kind | 26 | 19 / 7 / 0 | 8 | 6 | $1.75 |
| 4 | `2026-11-29T15-15-19-062Z` | Overview by name and links, system kind, an outcome for every correction | 26 | not marked | 5 | 6 | $2.33 |

What each run showed:

- Run 1: every answer was true, but the set was mostly "Can I X? No, because", and nothing explained how the main work is done.
- Run 2: more of the session work was covered (duplicates, slow pages, the city audit), but the instruction alone gave no overview questions.
- Run 3: every part got an overview question, with no repair needed. One overview came from a prototype folder, and the generator dropped a correction that disagreed with a document.
- Run 4: no prototype overviews, the first database schema question, and all 52 corrections decided (9 questions, 11 covered, 32 not lasting). One "covered" was wrong: the correction about telling the owner before a casaserver rerun was matched to a question about a different rule.

The truth checks found no false answer. They found 4 places where the bjjgym documents disagree with each other: `gym-facts-fetch.md` still says "Do option A first" for the stopped OCR work, design-system decisions 8 and 9 still list green fills and coloured tags, `docs/now.md` decision 4 rolls back without the control check, and the cause of the slow city pages is only in a history file.

## Find runs

### 2026-11-29: the first flow test

Output: `2026-11-29T15-15-19-062Z/find-2026-11-29T15-30-18-438Z.md` and `.json`. 7 questions of run 4 (6 whose reference quote is in both versions, and 1 gap question), on "Original map" and "Docs organized by task". 14 sessions, 37 seconds, $1.16.

| Question | Original map | Docs organized by task |
| --- | --- | --- |
| 8. overview: what data v2 is for | found, 3 turns | found, 4 turns |
| 9. system: which v2 tables hold the gym data | found, 7 turns | found, 4 turns |
| 12. state: OCR of timetable images | found in another file, 5 turns | found in another file, 5 turns |
| 14. system: how a duplicate gym merge works | found, 3 turns | found, 4 turns |
| 16. rule: competition and popularity in the city list | found, 6 turns | found, 6 turns |
| 18. why: why city pages got slow | found, 4 turns | found, 4 turns |
| 26. gap: how to share a prototype with the owner | not in the context (right), 15 turns | not in the context (right), 12 turns |
| Total | 43 turns, $0.59 | 39 turns, $0.56 |

The flow works. The two versions are close: one run and 7 questions cannot tell them apart, except perhaps the schema question (7 turns against 4). Proving that something is missing is the most expensive question.
