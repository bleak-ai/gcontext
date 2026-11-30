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

## Noise: two runs of the same version (2026-11-30)

The agent is not deterministic, so two runs of the same version with the same questions differ. This trial measures how much. It ran each set a second time with [structure-real-trial.mjs](../test/structure-real-trial.mjs) (`find --rerun`, then `noise`). The saved states of each run are in `out/bjjgym-813b6b/map-versions/structure-trials/`.

| Version | Questions | Passed, run 1 and run 2 | Passed to failed, or back | Status changes | Tokens, run 1 and run 2 | Difference in tokens |
| --- | --- | --- | --- | --- | --- | --- |
| Original map | 29 of trial 2 | 29 and 29 | 0 | 1 (found, then found in another file) | 1.71M and 1.52M | 11% less |
| Guides by task | 29 of trial 2 | 28 and 28 (1 needs a review in both) | 0 | 0 | 1.02M and 1.13M | 11% more |
| Original map | 49 from real sessions (trial 3) | 49 and 49 | 0 | 3 (found in another file, then found) | 2.20M and 2.12M | 3% less |

- Found count: no question changed between passed and not passed, in 107 pairs of sessions. The difference in the found count is 0.
- Tokens: the total of a set changed by 3% to 11%. On the questions of the verdict only (18 or 19, without the held-out ones) it changed by 14% (Original map) and 16% (Guides by task). One question alone can use from 0.26 to 2.4 times the tokens of its first run, so the tokens of one question say little.
- The judge: 35 saved results with a judge verdict were judged 4 more times each. A pass turned into a fail, or the other way, in 2 of 140 verdicts. One of them is in the saved data: the same cited file and the same quote passed on one version and failed on the other.
- The verdict of trial 2 holds: with any pair of runs, both versions pass 18 of 18, and "Guides by task" uses 49% to 67% of the tokens.

The verdict rule now uses these numbers (`NOISE` in [structure-verdict.mjs](../src/ui/structure-verdict.mjs)). More passed questions must be more than the noise of the found count (0). The same number of passed questions is better only with a token cut of more than two times the token noise: at most 68% of the tokens, not 80% as before. It is two times because the noise comes from only 3 pairs of runs. The verdict shows the noise and the share it used.

A mistake in this trial: the second run on "Guides by task" had no question filter, so it also ran the 25 questions of trial 1 on that version, for about $1.80. Those results are in the dashboard. The verdict of that pair in the dashboard now mixes both question sets (27 to 26 passed of 33), and the misses of the trial 1 questions are facts that these versions do not hold.

Cost: $6.20 for the second runs of the 29 questions (with the mistake), $6.68 for the two runs of the 49 questions, about $5 for the judge calls (not measured).

### A grading fix found in this trial: the judge did not see the quoted line

When a file is long, the judge gets a cut of it around the quote of the agent. The cut took 80 lines before the quoted line and then kept the first 12,000 characters. In a file with long lines the quoted line was past that limit. Example in the files: on "Original map" the agent cited `docs/decisions/city-pages.md` (30,580 characters) for the Visitor friendly score. The quoted line was 16,835 characters after the start of the cut, so the judge said "the quoted scoring sentence does not appear in the cited excerpt". The cut now grows from the quoted line to both sides (`quoteExcerpt` in [map-find.mjs](../src/ui/map-find.mjs), failure 33 of the E2E check, written before the fix).
