# File structure trials

Real runs of the method in [file-structure-method.md](file-structure-method.md). Each trial gives the versions, the questions, the verdict and what it taught. The results are in the dashboard data of the project (`out/bjjgym-813b6b/`), which git ignores.

## Trial 1: small fixes on "Docs organized by task" (2026-11-29)

- Questions: the 25 usable questions of generator run 4 (`2026-11-29T15-15-19-062Z`), made from "Docs organized by task".
- Starting version: "Docs organized by task": 21 found, 4 found in another file, 0 missed.
- Refactor: from the evidence of 3 questions. It added an SEO overview at the top of `docs/seo/index.md`, a start-a-wave guide, and gave the compact gym rules and the old-gyms rule one home each. bjjgym branch `docs/context-health-trial`, commit `ef029838`.
- Verdict: not better. Both versions passed every graded question, so only a 20% token cut could make it better, and it used 95% of the tokens. The SEO overview question went from 9 tool calls and 88k tokens to 3 calls and 21k tokens.
- What it taught: a test set where everything passes cannot show a better structure. One question had no reference text left after the refactor.

## Trial 2: guides by task from "Original map" (2026-11-29)

- Questions: 29 usable questions of a new generator run made from "Original map" (`2026-11-29T17-29-03-943Z`, $3.10). The 25 questions of trial 1 were not used: on "Original map" their 11 misses were facts that did not exist yet, not structure problems.
- Starting version: "Original map" (bjjgym commit `bd5383b6` plus 6 untracked files, branch `trial/from-original-map`): 25 found, 4 found in another file, 0 missed, but 8 of the 19 evidence questions took 5 to 14 tool calls.
- Refactor: from the evidence of 11 questions. A task table in `CLAUDE.md`, 4 guides in `docs/guides/` (ship a change, deploy extraction code, gym facts sources, Smoothcomp data), a run history split out of the orchestrator, a strategy "Now" block with rules for wave work, the city pages decisions rewritten by part of the page, a status table for plans, and stale facts corrected. Version "Guides by task (from Original map)".
- First verdict: not better, 19 to 17 found at 49% of the tokens. Both misses were wrong grades: the judge saw only 6 lines around the quote, and one reference held a stale warning that the refactor had corrected (checked in `factory/Makefile`).
- After the judge fixes and `map-regrade`: better. 18 of 18 found on both versions, held out 10 of 10 on both, tokens 1.18M to 586k (49%), no question worse, 1 question needs a review (the corrected warning). The slowest question went from 14 tool calls and 175k tokens to 2 calls and 19k tokens.
- Cost: about $9.40 of find runs for both trials, plus $3.10 for the generator.
