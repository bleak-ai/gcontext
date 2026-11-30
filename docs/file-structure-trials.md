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

## Trial 3: questions from the files that real sessions read (2026-11-30)

- Why: questions of the generator pass on the version they come from (learning 17). So this trial takes the place of each answer from real work, not from an agent that explores the version.
- Questions: the report of bjjgym lists the files that past sessions read. All 52 project files are in "Original map". The new `needs` step of [questions-real-trial.mjs](../test/questions-real-trial.mjs) gave one Opus agent each file with the goals of the sessions that read it, and asked for one question that such work needs from that file. Code checked every quote and that the source is the file of the item. 49 questions for 51 files, 2 files skipped as lists of links (`2026-11-29T23-58-47-222Z`, $3.66). 9 of the files had no link path in the report, 23 were reached by search.
- Result on "Original map": 49 of 49 passed, in both runs (39 found and 10 found in another file, then 42 and 7). No question failed at the start.
- What it taught: with a question in its hands, the find agent searches until it finds the text. In a project of 169 files it reaches every fact, also in a file with no link. So this source does not give failures either. The only misses in all bjjgym runs are on the questions of a newer version (trial 1 questions on "Original map"): see trial 7. The found count cannot tell structures apart here. The tokens and the tool calls can.
- "Found in another file" was checked: the judge read the cited text of all 32 such results. It passed 19 and failed 13. The failed ones that I read in the files were right answers in a second home of the fact (for example the Visitor friendly score in `docs/decisions/city-pages.md`), and one was the grading bug of the section above. So "found in another file" stays a pass.
- No question failed, so the failures that step 2 asks for come from trial 7. The refactor from this evidence is trial 6.

## Trial 4, the control: a refactor that is bad on purpose (2026-11-30)

- Refactor: [structure-bad-refactor.mjs](../test/structure-bad-refactor.mjs) moved all 168 context files of "Original map" except `CLAUDE.md` to one flat folder with names without meaning (`docs/f001.md` to `docs/f168.md`). No text changed, so every reference quote stays and code grades every question. Every link and every path in the files now points to a file that is gone. bjjgym branch `trial/bad-control`, commits `061b82bc` and the one after it, made from `60d1bc33` (the files of "Original map"). Never merged, and bjjgym is back on `docs/context-health-trial`. Version "Bad on purpose (control)". The files are under `docs/` because the tool drops a file with no link from the context when it is in another folder.
- Questions: the 29 of trial 2 and the 49 of trial 3, one run with real agents.
- Verdict: not better. Both versions pass 52 of 52, held out 26 of 26. The control uses 3.17M tokens against 2.44M (130%), and 317 tool calls against 244. No question got worse in the grading.

| Questions | Tokens, Original map | Tokens, control | Share | Tool calls |
| --- | --- | --- | --- | --- |
| Trial 2, in the verdict (19) | 1.06M | 1.52M | 144% | 97 to 145 |
| Trial 2, held out (10) | 0.46M | 0.48M | 104% | 43 to 51 |
| Trial 3, in the verdict (33) | 1.37M | 1.65M | 120% | 147 to 172 |
| Trial 3, held out (16) | 0.75M | 0.68M | 92% | 68 to 82 |

- What it taught: the verdict is right, but the signal is small. A structure with no working link and no file name with meaning still lets the agent find all 78 answers by search, for 30% more tokens. The token noise is up to 16%, and the held-out questions alone do not show the damage (104% and 92%). So the method can show a large loss or gain in tokens, and it cannot show a failure to find.
- Cost: $6.14.

## Trial 5: the full flow on gcontext-framework (2026-11-30)

- Project: gcontext-framework had uncommitted work on `main`, so the trial did not touch its folder. It ran in a git worktree, `/Users/bsampera/Documents/bleak-dev/gcontext-framework-trial`, on the new branch `trial/context-health-flow` made from commit `0dfa8632` (a clean tree). The worktree is its own project in the dashboard (`gcontext-framework-trial-c10df9`). The questions used the report of the real project (`--report`).
- Accepted by the owner (2026-11-30): the worktree counts as the run on gcontext-framework. It is the same git repository, the trial branch lives in it, and the uncommitted work in the real folder stays untouched.
- Step 1, the version: "Start (main 0dfa8632)", 495 context files, 3 entry files (`CLAUDE.md`, `docs/product/vision.md`, `AGENTS.md`).
- Step 1b, the questions: 25 usable questions of a generator run (`2026-11-30T00-31-11-632Z`, $1.92, no set problems) and 29 from the 30 files that the most sessions read (`2026-11-30T00-31-13-671Z`, $0.83). 54 in all, 18 held out.
- Steps 2 and 3, the start: 54 of 54 passed (26 found, 28 found in another file), 0 missed. 2.14M tokens and 352 tool calls. 46 questions took more than 4 tool calls. The session questions point at decision records in `dev/history/`, and the agent cited the current guide in `docs/` for 25 of the 29. That is two homes for a fact, by the design of the project.
- Step 4, the refactor: a Fable subagent got the refactor prompt of the dashboard with the evidence of 34 questions. I approved its plan in advance. One commit, `71495f12`, 28 Markdown files: the task table moved from `docs/index.md` into `AGENTS.md` with 13 new rows, 10 results that a history record and a guide both held now live only in the guide (the record links to it), `others.md` became `other-jobs.md`, and 2 guides got links to product files. No code changed.
- Step 5: saved through the API as "Task table and one home (trial)".
- Step 6, the verdict: not better. Both versions pass 36 of 36, held out 18 of 18. Tokens 1.41M to 1.46M (104%), tool calls 230 to 210. On the held-out questions the tokens went from 0.74M to 0.88M (120%), tool calls 122 to 126. No question got worse in the grading. 8 questions went from "found in another file" to "found", which is the one home at work, but it did not make the search shorter.
- Limits of this trial: the subagent read the reference quotes of the 36 questions of the verdict in the saved state file, to keep the exact words when it moved text. It did not read the held-out ones. So the main line could be biased toward these questions, and it still shows no gain. The larger `AGENTS.md` is read at the start of each session, which costs tokens on every question. The checks of the project (`npm run e2e:public`) did not run, because the worktree has no `node_modules`.
- What it taught: the flow works end to end on a second project, with a project copy when the tree is not clean. The learnings of bjjgym hold: every question passes at the start and after, so only tokens can decide, and a refactor of 28 files with a larger entry file moves the tokens less than the noise. A fact with two homes shows as "found in another file", not as a failure.
- Cost: $2.75 for the questions and $8.33 for the three find runs. The refactor subagent used 218k tokens.

## The decision on step 2: show the problem questions

Step 2 of the goal asks for a trial where some questions fail at the start, to show how many failures a refactor fixes. No honest source gave such failures: not the generator, not the files of real sessions, not a structure that is bad on purpose, on two projects (288 find sessions on the starting versions and the control, 0 missed). The options were: count a slow question as a problem, limit the find agent (a few tool calls, or no search), or accept that the method measures only the cost of finding.

Decided with the owner (2026-11-30): the verdict shows the problem questions, missed or passed with more than 4 tool calls, as a second line. The found count and the tokens still decide. The failure list is in the E2E check (34 to 39), written before the code.

The line on the trials above, from the saved results:

| Trial | Problems, in the verdict | Fixed, new | Problems, held out |
| --- | --- | --- | --- |
| Trial 2, the 19 questions of its set, run 1 | 8 to 3 of 19 | | 5 to 4 of 10 |
| Trial 2, run 2 | 10 to 2 of 19 | | 5 to 4 of 10 |
| Trial 4, the control (78 questions) | 21 to 32 of 52 | 4 fixed, 15 new | 11 to 18 of 26 |
| Trial 5, gcontext-framework | 29 to 28 of 36 | 6 fixed, 5 new | 17 to 15 of 18 |

Two runs of the same version differ by 1 to 4 in this count (8 and 10 of 19, 3 and 2 of 19, 15 and 11 of 33). So the control is clearly worse, trial 2 is clearly better, and trial 5 shows no change.

## Trial 6: a refactor from the session questions (2026-11-30)

- Questions: the 49 questions of trial 3. They come from the files that real sessions read, not from an agent that explores the version. 33 are in the verdict and 16 are held out. The 29 questions of trial 2 ran too, as a second check: this refactor never saw them.
- Starting version: "Original map". All 49 passed, and 11 of the 33 were problem questions (passed with more than 4 tool calls). No question was missed, so the problems are the failures of this trial.
- Refactor: a Fable subagent got the refactor prompt of the dashboard with the evidence of 15 session questions (the slow ones and the ones found in another file), and no access to the data folder of context-health. I approved its plan in advance. bjjgym branch `trial/session-needs` from `60d1bc33`, commit `f826b4dd`, 23 Markdown files: a task list in `CLAUDE.md` (5,453 to 6,780 bytes), the scope section first in the SEO strategy, one home for the gear approval rule, the city rows and the gear teaser, the open mat decisions in one list, an index of plans, a task table and a topic index in the data v2 files, and stale lines about the language rerun replaced by a pointer. Never merged, and bjjgym is back on `docs/context-health-trial`. Version "Task routing from session questions".
- Verdict: not better. Both versions pass every question. In the dashboard, with both sets together: found 52 to 52 of 52, held out 26 to 26, tokens 2.44M to 2.69M (110%), problems 21 to 22.

| Questions | Problems at the start | After | Fixed | New | Tokens | Tool calls |
| --- | --- | --- | --- | --- | --- | --- |
| Session questions, in the verdict (33) | 11 | 13 | 6 | 8 | 1.37M to 1.45M (106%) | 147 to 142 |
| Session questions, held out (16) | 6 | 5 | 3 | 2 | 0.75M to 0.82M (110%) | 68 to 67 |
| Trial 2 questions, never seen (29) | 15 | 12 | 4 | 1 | 1.52M to 1.67M (110%) | 140 to 140 |

- How many failures the refactor fixed: 6 of the 11 problem questions it saw became fast, but 8 other questions became slow, so the count went from 11 to 13. Held out: 3 of 6 fixed and 2 new, 6 to 5. Two runs of the same version already change 8 of these 33 questions between slow and fast (15 and 11 problems in the two runs of trial 3). So the fixed and the new questions here are inside the noise, and the refactor shows no gain.
- All 4 session questions that were found in another file are now found in the reference file, which is the one home at work. As on gcontext-framework, it did not make the search shorter.
- What it taught: the method does not flatter a refactor. With trial 7, of five refactors it calls two better (trials 2 and 7), two not better (trials 5 and 6, tokens 104% and 110%), and the bad one clearly worse (trial 4, 130%, problems 21 to 32). A larger entry file and more index text cost tokens on every question, and an agent with a question searches first in any case.
- Cost: $5.95 for the find runs. The subagent used 236k tokens.

## Trial 7: questions from a newer version, with failures at the start (2026-11-30)

This is the trial that step 2 of the goal asks for: the questions do not come from the version under test, and some fail at the start.

- Questions: the 25 questions of trial 1. The generator made them from "Docs organized by task", a newer version that the owner wrote by hand. The version under test is "Original map", which is older. No file of "Original map" holds most of the reference quotes, so the judge checks the points of each reference against the files that the agent read. 17 questions are in the verdict line and 8 are held out.
- Start, a fresh run on "Original map": 14 passed, 6 missed, 5 need a review. Against the saved run of the day before, no question changed between passed and not passed.
- Refactor: a Fable subagent got the refactor prompt of the dashboard with the evidence of 9 questions (5 missed, 2 found in another file, 2 slow), and no access to the data folder of context-health. It never saw the newer version, the reference answers or the held-out questions. I approved its plan in advance. bjjgym branch `trial/newer-questions` from `60d1bc33`, commit `b9bee725`, 31 Markdown files, 5 of them new: a front door for the SEO work (`docs/seo/README.md`), a cap fix guide (`docs/data-v2/cap-fix.md`), an index of plans with the state of each, a guide to the city table, an index of the audits, and old statements marked as replaced. Never merged, and bjjgym is back on `docs/context-health-trial`. Version "One guide per task (newer questions)".
- Verdict: better. Found 9 to 12 of the 14 questions that are graded on both versions, tokens 903k to 493k (55%), no question worse. Held out: 5 to 5 of 6.

| Questions | Missed at the start | Fixed | Still missed | Need a review, before and after |
| --- | --- | --- | --- | --- |
| In the verdict (17), the refactor saw their evidence | 5 | 3 | 2 | 3 and 3 |
| Held out (8) | 1 | 0 | 1 | 2 and 1 (one became missed) |

- The 3 fixed failures: the pieces and jobs of the SEO waves work (5 tool calls to 2), how to get gyms that the city cap left out extracted (13 to 3), and whether Barcelona may join the wave 1 batch (6 to 3). In "Original map" each answer was split over several files. The refactor brought the parts together in one guide, and the judge passed them against reference points that come from the owner's own newer version.
- The 2 still missed: the design folder (the point "search the code before removing a file" is not in the old documents) and the open and stopped plans (the old documents do not call two of the plans dropped). These are missing content. The subagent named both as content gaps and did not invent them.
- The held-out line shows no gain: the one held-out failure (the steps to ship a title change) is still missed, and one held-out question went from "needs a review" to missed. So the proof is for the questions that the refactor saw. For other questions of the same work it is not shown.
- A correction to trial 2: its text says that the misses of these questions on "Original map" were facts that did not exist yet. That was too strong. 3 of the 5 were facts that existed in parts, in several files.
- Not done: the other 78 questions did not run on this version, so a loss on them is not ruled out.
- What it taught: questions from a newer version are the one source that fails at the start, because their answers ask for facts brought together or corrected later. The method then shows what a refactor fixes and what only new content can fix.
- Cost: $2.00 for the start run and $1.62 for the run after. The subagent used 257k tokens.

## The grading changes of this goal, and their checks

Three changes touched the grading or the verdict. For each one, the failure list and the case went into [e2e-file-structure.test.mjs](../test/e2e-file-structure.test.mjs) first, the check ran and failed, and then the code changed. No other change to the grading, the judge or the verdict rule was made.

| Change | Failures in the E2E check | How the check failed before the code | Code | Commit |
| --- | --- | --- | --- | --- |
| The noise in the verdict rule (tokens at most 68%) | 28 to 32 | "The verdict shows the noise it used (failure 31)": the verdict had no `noise` | `NOISE` and `CHEAPER` in `structure-verdict.mjs` | `b944e5b` |
| The judge text keeps the quoted line | 33 | The helper port question was "missed", expected "found (judged)": the cut of a file with long lines ended before the quoted line | `quoteExcerpt` in `map-find.mjs` | `5305e83` |
| The line of missed or slow questions | 34 to 39 | `problems` was undefined in the verdict | `problems` and `heldOutProblems` in `structure-verdict.mjs` | `ad4a40c` |

Each commit holds the check and the code together, so git does not show the order. The order is in the log of the session that did the work. No change turned a result into "better": the token rule became stricter, the judge fix did not change the grade of any saved result of trial 2, and the new line decides nothing.

## Running cost of this goal

Model cost of the trials on this page from "Noise" on, as the sessions report it: $6.20 and $6.68 (noise), $3.66 (session questions for bjjgym), $6.14 (control), $11.08 (gcontext-framework), $5.95 (trial 6), $3.62 (trial 7), and about $8 of judge calls that were not measured. About $51 in all. The three refactor subagents (218k, 236k and 257k tokens) and the session that drove the trials are not in this number. The owner lifted the $40 limit at the start of the work.

## Why two refactors were better and two were not (2026-11-30)

This section starts a new goal: make the refactor step reliable on bjjgym. It reads the saved results of trials 2, 5, 6 and 7 again and asks one question: what did the two better refactors change that the two others did not?

The numbers come from the results in the dashboard, saved in `structure-trials/state-reliability-start.json`, and from the four commits. `node test/structure-real-trial.mjs sets --state <file> --version <name>` prints them again. For trial 2 the dashboard holds the second run of both versions, so its token share is 66% here and not the 49% of the first run.

### Where the tokens of a find session go

A find session reads the entry file first, and then each tool result stays in the context of every later turn. So the text of call 2 of a session with 8 calls is paid 7 times. The table splits the tokens of the verdict questions by that rule: the entry files, the other files that the agent read, its searches, and the rest (the fixed part of each turn and the output).

| Trial | Verdict | Tokens | Entry files | Other reads | Searches | Tool calls | Answered with one file after the entry file | Slow questions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2, guides by task (19 questions) | better | 1,062k to 696k (66%) | 166k to 121k | 287k to 142k | 276k to 147k | 97 to 62 | 3 to 6 | 10 to 2 |
| 7, one guide per task (17) | better | 1,094k to 732k (67%) | 168k to 137k | 321k to 159k | 319k to 127k | 98 to 67 | 1 to 4 | 8 to 5 |
| 6, task routing (33 session questions) | not better | 1,373k to 1,451k (106%) | 252k to 302k | 214k to 366k | 466k to 286k | 147 to 142 | 0 to 2 | 11 to 13 |
| 5, task table on gcontext-framework (36) | not better | 1,406k to 1,460k (104%) | 472k to 767k | 194k to 92k | 383k to 261k | 230 to 210 | 2 to 2 | 29 to 28 |

Trial 7 has all 17 questions in this table. Its verdict counts only the 14 that are graded on both versions (903k to 493k, 55%).

### The changes that helped

**A new short guide for one task, with the parts that were in several files.** Both better refactors wrote such guides, and the two others wrote none. Trial 2 (commit `c1eb65b2`) added `docs/guides/ship-a-change.md` (4.8k characters), `deploy-extraction-code.md` (3.3k), `gym-facts-sources.md` (4.7k) and `smoothcomp-and-competition-data.md` (4.0k). Trial 7 (commit `b9bee725`) added `docs/seo/README.md` (9.1k), `docs/data-v2/cap-fix.md` (10.2k), `docs/plans/README.md` (4.1k) and `docs/seo/city-table-guide.md` (3.8k). Each guide holds the answer itself, not a list of links.

**A line in the entry file that names the task and points at that guide.** After the entry file, the agent then opens one file and stops. Examples from the paths:

| Question | Before | After | The path after |
| --- | --- | --- | --- |
| Trial 2: where do the facts on a gym page come from, and does an AI text model write any of it? | 11 calls, 137k tokens | 2 calls, 19k | `CLAUDE.md`, then `docs/guides/gym-facts-sources.md` |
| Trial 2: Bernat said OK to commit. Can I push to main now? | 6 calls, 45k | 2 calls, 19k | `CLAUDE.md`, then `docs/guides/ship-a-change.md` |
| Trial 2: what is Smoothcomp used for in the extraction work? | 9 calls, 72k | 3 calls, 21k | `CLAUDE.md`, one search, then the Smoothcomp guide |
| Trial 7: how do we get the gyms that the city cap left out extracted? | 13 calls, 178k, missed | 3 calls, 24k, found | `CLAUDE.md`, one search, then `docs/data-v2/cap-fix.md` |
| Trial 7: what are the main pieces of the waves work? | 5 calls, 65k, missed | 2 calls, 21k, found | `CLAUDE.md`, then `docs/seo/README.md` |
| Trial 7: which plans are open or stopped? | 15 calls, 160k | 2 calls, 19k | `CLAUDE.md`, then `docs/plans/README.md` (still missed: two plans have no state in the old documents) |

**The gain comes from a few questions.** In trial 2, the 5 questions with the largest cut saved 328k tokens, and all 19 together saved 366k. In trial 7 the 5 largest cuts saved 398k, and all 17 together saved 362k, because 7 other questions cost a little more. These questions were missed at the start or took 8 to 15 tool calls, and each one asked about a task whose facts were in 3 or more files. The "Original map" had such questions in the sets of trials 2 and 7: 4 and 3 questions with 8 or more calls, and 5 missed ones in trial 7.

### The changes that cost tokens

**A longer entry file.** Every question reads it, and its text is paid again on every later turn. On gcontext-framework (commit `71495f12`) the task table moved into `AGENTS.md`, which grew from 3,307 to 11,398 bytes. The agent searched less (searches 383k to 261k, other reads 194k to 92k, tool calls 230 to 210), but the entry files went from 472k to 767k tokens, so the total rose to 104%. On bjjgym in trial 6 (commit `f826b4dd`) `CLAUDE.md` grew from 5,453 to 6,780 bytes, which cost about 50k tokens on 33 questions. The better refactors also made it longer (6,196 bytes in trial 2, 6,502 in trial 7), and their held-out questions, which no new guide served, went to 94% and 119% of the tokens.

**A line in the entry file that points at a long file with many topics.** Trial 6 put a task list in `CLAUDE.md` with lines such as "Data pipeline and extraction (city seed and cap, gym extraction and set 1, twins, publication, the runner): `docs/data-v2/ORCHESTRATOR.md`" and one line for each decisions file. The agent followed these lines, read the long file, did not see the fact, and searched after it. Before the refactor a search with the word of the fact went to the small right file at once.

| Question of trial 6 | Before | After | What the new line made the agent read |
| --- | --- | --- | --- |
| Which seed parts get an extraction job when a seed is imported? | 4 calls, 39k | 7 calls, 124k | `docs/data-v2/ORCHESTRATOR.md` (21k characters) before the search |
| Is an answer in the gear finder a hard filter or a preference? | 4 calls, 25k | 5 calls, 79k | `docs/decisions/gear-finder.md` (61k characters read) before the right file of 8k |
| Can the data factory write fields of a claimed gym? | 5 calls, 34k | 5 calls, 72k | `docs/decisions/claims-and-owners.md` (24k) first |

On the 33 questions the searches fell from 466k to 286k tokens, and the other reads rose from 214k to 366k. The agent changed a cheap search for an expensive read.

**More text in a file that many questions read.** Trial 6 added a task table to `ORCHESTRATOR.md` (18,090 to 20,203 bytes) and a topic index to the decision log. Trial 2 made `docs/decisions/city-pages.md` longer (30,585 to 33,453 bytes), and that file was then read in full for 2 questions that had read a part of it before.

### The changes that made no difference to the cost

**One home for a fact.** It works as designed: in trial 6 all 4 session questions that were found in another file are found in the reference file after it, and on gcontext-framework 8 questions made the same step. The agent needed as many tool calls as before. So one home matters when the other file holds an old or different value, not as a way to make the search shorter.

**Better routing for a question about one small fact.** A question such as "In the city table, what makes a gym count in the dupes column?" has a word that a search finds at once. The 33 session questions of trial 6 needed 4.5 tool calls on average at the start, and none more than 7. There was nothing large to win, and each added line was a cost.

### What follows for the refactor prompt

1. Work on the missed questions and the slowest questions first. Put them first in the evidence.
2. Fix such a question with one short guide for its task, which holds the answer and has the words of the task in its name. A list of links, or one more index, is not such a guide.
3. Do not make an entry file longer. A line for a new guide takes the place of a line that the guide covers. The evidence gives the size of the entry files.
4. Do not point from an entry file at a long file with many topics.
5. Leave a question alone when it was found with few tool calls, and leave its files in place.
6. Move text with its own words. The old prompt asked to "rewrite them as one coherent explanation", and a fact in new words can change, and code can no longer check it (learning 18).
7. Name missing content, and do not invent it (learning 26). The old prompt did not say this. The trial 7 agent did it because its brief said so.

The old prompt also asked to "design the file tree you would choose if you were writing the guidance today". No trial showed a gain from a new tree, and the control showed that even a tree with no working link costs only 30% more. So the new prompt asks for a small number of guides, not for a new tree.

## The new refactor prompt (2026-11-30)

The prompt of the dashboard changed from the analysis above. The failure cases 40 to 43 went into the E2E checks first, both checks failed, and then the text and the code changed.

| Part | Before | Now |
| --- | --- | --- |
| The order of the evidence | The order in which the questions were added | The missed questions first, then the questions with the most tool calls |
| What the trials showed | Not in the prompt | 8 lines after the causes (`LESSONS` in [structure-verdict.mjs](../src/ui/structure-verdict.mjs)): the gain is in a few questions, one short guide for a task, one line for it in an entry file, no longer entry file, leave the fast questions alone, one home where a value differs, move text with its own words, list missing content |
| The entry files | Not in the prompt | Each entry file of the version with its size, and "Keep each one at this size or smaller" |
| The file tree (page text) | "Design the file tree you would choose for those readers if you were writing the guidance today" | "Plan a small number of guides for them" and "Leave the rest of the file tree in place" |
| Moved text (page text) | "rewrite them as one coherent explanation" | "Move the text with its own words", and the guide must hold the instructions themselves |
| Missing content (page text) | Not in the prompt | "list it as missing content for the owner and do not write it from a guess" |
| The entry files (page text) | "keep only project-wide essentials and the main starting points" | The same, and one line for each new guide in place of the lines it covers, "so that the entry file does not grow", and no line that points at a long file with many topics |
| The last reply (page text) | The tree before and after, and one task traced | The same, and the size of each entry file before and after, and the list of missing content |

The approval of the plan, the principles and the causes did not change. The grading, the judge and the verdict rule did not change.

A known flaw that stays: a question that the judge passed shows as "but slow" in the evidence also when it took 4 tool calls or fewer. It is one row of the 9 below.

## Trial 8: three refactors with the new prompt (2026-11-30)

The plan, written before the runs.

- Start: "Original map", bjjgym commit `60d1bc33`. Three refactors, each by a new Fable subagent in its own git worktree, on the new branches `trial/prompt-v2-a`, `trial/prompt-v2-b` and `trial/prompt-v2-c`. Never merged. The folder of bjjgym goes to a trial branch only to save the version in the dashboard, and then back to `docs/context-health-trial`.
- The prompt: `node test/structure-real-trial.mjs prompt --version "Original map" --trial 2026-11-29T15-15-19-062Z`. It is the page text of the dashboard and the evidence of its API for the 25 questions of trial 7: 9 questions (5 missed, 2 found in another file, 2 passed by the judge), with the 8 held-out ones left out by the code. The evidence of the 78 other questions is taken out, as in trial 7, so that those questions are a check that the refactor never saw.
- The brief of each subagent: the prompt, my approval of its plan in advance, the branch rules, and three limits. It works only from the files in its worktree. It does not read the data folder of context-health. It does not read another branch or a later commit of bjjgym, because the newer version of the documents is there.
- The test: each new version runs the 25 questions and the 78 questions two times, through the API of three dashboards on the same data (one for each version, so the runs go side by side). The state of the dashboard is saved after each run.
- "Better": the verdict of `compareVersions` on the 25 questions, against the results of "Original map" that the dashboard held at the start (`state-reliability-start.json`). The goal asks for "better" in both runs for at least 2 of the 3 versions.
- "Worse on the 78 questions by more than the noise", fixed here before the runs. A version is worse when one of these is true in a run: it passes fewer of the questions that are graded on both versions, in the verdict line (52 questions) or in the held-out line (26), because the noise of the found count is 0. Or its 78 questions use more than 116% of the tokens of "Original map", because the token noise is 16%. Or its count of problem questions in the verdict line rises by more than 4, the noise of that count.
- The held-out questions are shown apart for each version and each run.
