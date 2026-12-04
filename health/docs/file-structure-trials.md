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

### The refactors

Each subagent wrote its plan, took the approval that the brief gave in advance, and made one commit of Markdown files only. I read the tool calls of the three subagents in their saved transcripts: no call read the data folder of context-health, another branch, a later commit or the main folder of bjjgym. The worktrees are removed, the branches stay, and bjjgym is on `docs/context-health-trial`.

| Version | Branch and commit | Files | New guides | `CLAUDE.md` (5,453 bytes at the start) | Subagent tokens |
| --- | --- | --- | --- | --- | --- |
| Prompt v2 refactor A | `trial/prompt-v2-a`, `49816e3b` | 21 | `docs/seo/waves-overview.md` (68 lines), `docs/seo/cap-fix.md` (46), `docs/plans/README.md` (53) | 5,416 | 228k |
| Prompt v2 refactor B | `trial/prompt-v2-b`, `99df2ff6` | 18 | `docs/seo/waves-work-and-recurring-jobs.md` (96), `docs/seo/city-cap-fix.md` (63), `docs/plans/README.md` (28) | 5,414 | 238k |
| Prompt v2 refactor C | `trial/prompt-v2-c`, `afda6ea9` | 17 | `docs/seo/README.md` (64), `docs/seo/cap-fix.md` (50), `docs/seo/city-audit.md` (42), `docs/plans/README.md` (42) | 5,450 | 257k |

The three agents followed the new prompt in the same way. Each wrote 3 or 4 guides of under 100 lines for the same tasks, gave each guide one line in `CLAUDE.md`, took other lines out so that the file did not grow, renamed and moved no file, and listed the missing content (the cap fix commands, the state of the results hub, the rule of the design folder). With the first prompt, the trial 7 agent changed 31 files and made `CLAUDE.md` 1,049 bytes longer.

### The verdict on the 25 questions of trial 7

`node test/structure-real-trial.mjs sets --state trial-8/state-<a|b|c>-run<1|2>.json --version "Prompt v2 refactor <A|B|C>" --trial 2026-11-29T15-15-19-062Z`. Passed counts the questions that are graded on both versions.

| Version | Run | Verdict | Passed, in the verdict | Tokens | Problems (fixed, new) | Got worse |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1 | better | 9 to 10 of 14 | 903k to 551k (61%) | 6 to 5 (1, 0) | none |
| A | 2 | better | 9 to 10 of 14 | 903k to 537k (59%) | 6 to 5 (1, 0) | none |
| B | 1 | better | 9 to 9 of 14 | 903k to 468k (52%) | 6 to 7 (1, 2) | the city table |
| B | 2 | not better | 9 to 8 of 14 | 903k to 518k (57%) | 6 to 8 (1, 3) | the city table, the old gyms on a city page |
| C | 1 | better | 9 to 11 of 13 | 743k to 534k (72%) | 5 to 4 (2, 1) | none |
| C | 2 | better | 8 to 10 of 12 | 663k to 395k (60%) | 4 to 4 (2, 2) | none |

The held-out questions of this set, apart (8 questions, 6 of them graded on both versions):

| Version | Run | Passed, held out | Problems, held out (fixed, new) | Tokens of the 8 | Tool calls |
| --- | --- | --- | --- | --- | --- |
| A | 1 | 5 to 5 of 6 | 1 to 2 (0, 1) | 294k to 294k (100%) | 28 to 28 |
| A | 2 | 5 to 5 of 6 | 1 to 2 (0, 1) | 294k to 302k (103%) | 28 to 30 |
| B | 1 | 5 to 5 of 6 | 1 to 3 (0, 2) | 294k to 304k (104%) | 28 to 33 |
| B | 2 | 5 to 4 of 6 | 1 to 2 (0, 1) | 294k to 262k (89%) | 28 to 28 |
| C | 1 | 5 to 5 of 6 | 1 to 3 (0, 2) | 294k to 308k (105%) | 28 to 32 |
| C | 2 | 5 to 5 of 6 | 1 to 1 (0, 0) | 294k to 296k (101%) | 28 to 30 |

So A and C are "better" in both runs, and B is "better" in one run of two. The held-out line shows no gain in any version, as in trial 7: the one held-out failure (the steps to ship a title change) is still missed in all 6 runs.

### The check for losses on the 78 questions

The same command with `--trial 2026-11-29T17-29-03-943Z,2026-11-29T23-58-47-222Z`. No refactor agent saw these questions.

| Version | Run | Passed, in the verdict | Passed, held out | Tokens, verdict line (52) | Tokens, held out (26) | Tokens, all 78 | Problems, verdict line (fixed, new) | Problems, held out |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 1 | 52 to 52 | 26 to 26 | 103% | 89% | 98% | 21 to 20 (8, 7) | 11 to 9 |
| A | 2 | 52 to 52 | 26 to 26 | 100% | 96% | 98% | 21 to 25 (5, 9) | 11 to 10 |
| B | 1 | 52 to 52 | 26 to 26 | 102% | 95% | 99% | 21 to 17 (9, 5) | 11 to 10 |
| B | 2 | 52 to 52 | 26 to 26 | 109% | 87% | 102% | 21 to 22 (7, 8) | 11 to 8 |
| C | 1 | 52 to 52 | 26 to 26 | 99% | 98% | 99% | 21 to 21 (7, 7) | 11 to 9 |
| C | 2 | 52 to 52 | 26 to 26 | 103% | 90% | 99% | 21 to 23 (6, 8) | 11 to 8 |

No version is worse by the rule that was fixed before the runs: no question was lost in 468 sessions, the tokens of the 78 questions are at 98% to 102% (the limit is 116%), and the problem count rises by 4 at most (run 2 of A, which is at the limit of that noise and not above it). The entry file part of the tokens stayed flat (418k at the start, 399k to 421k after), because `CLAUDE.md` did not grow. The first prompt gave 110% on these questions in trial 6.

### What the refactors fixed, and what they did not

| Question of the 25 (in the verdict) | Start | A | B | C | Why |
| --- | --- | --- | --- | --- | --- |
| How do we get the gyms that the city cap left out extracted? | missed, 13 calls | found, 3 and 3 | found, 2 and 3 | found, 3 and 3 | The cap fix guide. Fixed in all 6 runs |
| Can Barcelona join the wave 1 cap fix batch? | missed, 6 calls | missed, 3 and 4 | missed, 3 and 3 | found, 4 and 4 | The agent finds the guide. The judge wants the point "Bernat approves the city list per batch". Guides A and B say that a run needs the OK of Bernat, and the judge does not take that |
| What are the main pieces of the waves work? | missed, 5 calls | missed, 2 and 3 | missed, 3 and 3 | missed, 3 and 2 | The agent finds the guide in 2 or 3 calls. The judge wants a decisions file named as its own piece, and no guide names one. The trial 7 guide did |
| Which plans are open or stopped? | missed, 15 calls | missed, 3 and 3 | missed, 3 and 3 | needs a review, 4 and 5 | Missing content: the old documents give no state for two plans. All three agents said so |
| What kind of files are in the design folder? | missed, 4 calls | missed | missed | missed | Missing content, as in trial 7 |
| What is the city table for, and how is it read? | found in another file | found | missed, both runs | found | B moved the reading rules into its guide and left "read only" in `ops/README.md`. The agent cites the guide, and the point is not there. This is a loss that the refactor made |
| Why do old gyms still appear on a switched city page? | found in another file | the same | found, then missed | the same | The judge passed the text of B in run 1 and failed it in run 2 for the point "not on the map" |

Each version cut the tool calls of the missed questions (15 to 3, 13 to 3, 6 to 3, 5 to 2), also where the judge still fails the answer. That is why the tokens fall to 52% to 72% in every run.

### What it taught

- Criterion 4 of the goal holds: 2 of the 3 refactors are "better" in both runs (A and C), and none is worse on the 78 questions by more than the noise. With the first prompt, 2 of 4 refactors were better.
- What is now steady: the shape of the refactor (3 or 4 short guides, the same tasks, no longer entry file, no moved file), the cut of the tokens on the questions it saw (52% to 61% in 5 runs and 72% in one, where 68% is the limit of the token rule), and no loss on other questions (468 of 468 passed, tokens 98% to 102%).
- What is not steady: the number of fixed failures. A fixed 1, B fixed 1 and broke 1, C fixed 2, and trial 7 fixed 3. The agent reaches the new guide in 2 or 3 calls every time. The pass then depends on one point of the reference being in the guide in clear words, and these references come from a newer version that the refactor never sees. So this part measures content as much as structure.
- The noise of the found count is not 0 when the judge grades. In the 3 pairs of runs on the 25 questions, 2 of 75 results went from passed to missed with no change in the files (the old gyms question in B, and a held-out question about the button colour in B, whose file `docs/decisions/design-system.md` no refactor touched), and 3 more went between a grade and "needs a review". On the 78 questions, which code grades, 0 of 234 pairs changed. A margin of one question, as in A and B, is inside that noise. The token cut is not.
- "Move the text with its own words" kept code grading alive: of the 78 questions, none needed the judge in A and C, and one did in B. It also has a cost. A guide made of moved text holds what the old files said and not more, so a point such as "Bernat approves the city list per batch" is there only if the agent took the right sentence.
- The held-out questions show no gain in any of the 7 runs of trials 7 and 8. The method proves the refactor for the questions that it saw.

### What trial 8 proves, and what it does not

Proved, on bjjgym:

- Agents follow the new prompt in the same way. Three of three wrote 3 or 4 short guides for the same tasks and kept `CLAUDE.md` from growing. With the first prompt, the four refactors each made a different kind of change.
- It makes the questions that it saw cheaper, in every run: 52% to 72% of the tokens in 6 of 6 runs.
- It does no harm to other questions: 0 of 78 lost, tokens at 98% to 102%. The first prompt gave 110% on the same questions in trial 6.

Not proved:

- That it fixes more failures than the first prompt. It fixed 1, 1 and 2 missed questions, and the first prompt fixed 3 in trial 7. That is one old run against three new ones, so it does not show a loss either.
- That the gain reaches questions that the refactor did not see. The held-out line shows no gain in any run.
- That it helps where the first prompt lost. The test used the evidence of trial 7, where the first prompt had won. The cases of trial 6 (session questions) and trial 5 (gcontext-framework) did not run again. There the new prompt would probably change less, which is "no harm" and not "better".

In short: the new prompt is consistent, cheaper and safe. It is not shown to repair more missed questions.

### Side effects of the new prompt, for the owner to review

- To keep `CLAUDE.md` at its size, each agent took lines out of it. All three removed the pointers to the scoreboard and the change log and the stale sentence about the language run. A and C removed the line for `docs/PLAN.md`. A and B removed the sentence about `factory-status.py --check`, and B and C the command `uv run ops/weekly-report.py`. B also removed the command `uv run ops/gsc.py date 7 10` with the guardrail of 22 clicks. The moved text is in the new guides, but the owner must check that no line left the entry file that every session needs.
- The new lines in `CLAUDE.md` use the words of the evidence questions. B wrote "Get passing gyms that the city cap left out extracted and live (cap fix)", which is close to the question of the benchmark. The prompt asks for "the task in the words of a person who starts it", and the evidence is where the agent finds those words. So the questions of the evidence get a route in their own words, and the held-out questions and the 78 others are the fair check.
- Each agent also corrected stale facts that the project files prove, without being asked: the language run that "continues" (it stopped on 2026-11-12), and "design approved, not built" for a city page design that is live since 2026-11-08.

### What the three agents found, with no contact between them

The lists of missing content of the three reports agree, which makes them a result of their own. All three named the first four points, and at least two named each of the others:

- No file holds the commands of the cap fix: the one that moves seed rows from `city_more` to `cap`, and the one that queues a batch. `ops/queue-new-only-seed-cities.py` queues only cities with a competition row.
- The demand cap rule is only a row in `docs/seo/log.md`. It has no row in the decision log, which rule 3 of the project asks for.
- No file says if the results hub is open, stopped or dropped.
- No file says which steps of the old weekly ritual still run after the weekly loop replaced it.
- No file gives a state after 2026-11-11 for the other plans (B and C).
- A contradiction (all three): `docs/data-v2/ORCHESTRATOR.md` says that `factory-status.py --check` fails on the old factory STOP file. The script and `ops/README.md` say that it looks only at the v2 runner.
- A broken link (A and C): `docs/decisions/gear-finder.md` links to `plans/gear-admin.md`, which is not in git.

These are the content fixes that no refactor can make. The two questions that stay missed in every version (the plans and the design folder) need them.

### The models

The find sessions and the judge use Sonnet (`claude-sonnet-5-5`), set in `runFind` in [server.mjs](../src/ui/server.mjs) and in `judgeAnswer` in [map-judge.mjs](../src/ui/map-judge.mjs). All trials on this page ran that way, so their results can be compared. Fable ran only the three refactor subagents. A find run with another model would need new runs of the parent version and new noise numbers.

### How the runs were driven

- Three dashboards ran on ports 4767 to 4769 over the same data folder, one for each version, because one dashboard runs one question at a time for a project. Each write is one short database transaction, and no result was lost or doubled in 618 sessions. The three versions took about 75 minutes side by side.
- One refactor slot is open at a time, so the three versions were saved one after the other: the folder of bjjgym at `60d1bc33` to start the refactor (the dashboard saw no changed file against "Original map"), then at the trial commit to review and save.
- The `sets` step of [structure-real-trial.mjs](../test/structure-real-trial.mjs) gives the verdict for one set of questions from a saved state file. The verdict in the dashboard itself mixes all 103 questions of a version, so it is not the number of the tables above.

### Cost

The find sessions (Sonnet, as in all trials): $21.70 for the three first runs and $21.58 for the three second runs, $43.28 in all (618 sessions). The judge ran for 14 to 17 questions in each run, 92 calls in all, which the dashboard does not price. The three Fable subagents used 228k, 238k and 257k tokens.

## Running cost of the reliability goal

Model cost of this goal, as the sessions report it: $43.28 for the find runs of trial 8, plus 92 judge calls that are not priced. The analysis and the prompt change made no model call from the dashboard. The three refactor subagents (723k tokens together) and the session that drove the work are not in this number.

## A finding outside the trials: the project list of the dashboard is slow to load (2026-11-30)

The first page shows "Reading local projects…" for a long time. Measured on the data of this machine: the first load of the list takes 12.6 seconds, and a second load takes 0.05 seconds.

| Project | Session logs of Claude Code | Time to read the project |
| --- | --- | --- |
| bjjgym | 67 files, 389 MB | 5.0 s |
| gcontext-framework | 202 files, 412 MB | 6.0 s |
| marketing-agent, show-context, gcontext-framework-trial | small | 0.9 s, 0.7 s, 0.01 s |

- The cause is the count of new sessions on each project card (`pendingSessions` in [projects.mjs](../src/ui/projects.mjs)). It calls `readSessions`, which reads every session log of the project in full: 4.8 s for bjjgym and 5.9 s for gcontext-framework. The stamp of the files takes 2 ms and `planIntents` takes 9 ms.
- The count is kept in memory with a stamp of the session files. A new server process has no count, and a count is thrown away when a session file of the project changes. So with a Claude Code session open in a project, each load of the list pays again.
- The request for the list waits for all the counts, so the page shows nothing until the slowest project is read.
- Not fixed yet. The fix that fits: give the list at once with the last known count, and count again in the background, off the thread that answers requests. Its failure case goes into the E2E check of the dashboard first.
