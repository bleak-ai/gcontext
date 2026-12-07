# How to find a better file structure, and prove it

This page is about problem 2 of context-health: how to organize the context files. Problem 1 is in [questions/](questions/index.md). It makes the questions that the context must answer. This page uses those questions to compare structures.

## The goal

We test the structure of the context files. We do not test their contents.

A good structure helps the agent find the right place with fewer tool calls and fewer tokens. We change the structure in one large step, then we compare the new version with the old version. This method is for large restructurings, not for small edits.

The agent is not deterministic. The results are not exact. The method must give a useful signal, not a proof.

## The questions

The question generator of problem 1 makes the questions. Each question has a reference quote, its source files, points, and sometimes an outdated version. Its quote is real: code checks it. A question with `inContext: false` does not go into this benchmark.

So a missed question shows a structure problem. It does not show missing content.

Every third question, in the order that they were added, is held out. It stays out of the refactor evidence. The verdict shows it on a separate line, as a light check that the new structure does not help only the questions that the refactor saw.

## How it works

| Step | What happens | Where |
| --- | --- | --- |
| 1. Save a version | Map versions save a copy of the context files. | [map-versions.mjs](../src/ui/map-versions.mjs) |
| 1b. Load the questions | **Import generated questions** adds the kept questions of a generator trial (`map-versions/question-trials/` in the data folder of the project). It skips gap questions, questions that failed their checks, and questions that are already there. | `importQuestions` in [map-versions.mjs](../src/ui/map-versions.mjs), `questionTrials` in [server.mjs](../src/ui/server.mjs) |
| 2. Run the questions | Find mode runs one short Claude Code session (Sonnet) for each question, in a folder with the saved files of the version, with Read, Grep and Glob only. The agent gives the file and an exact quote. Code grades it: found, found in another file, or missed. | [map-find.mjs](../src/ui/map-find.mjs), `runFind` in [server.mjs](../src/ui/server.mjs) |
| 3. Keep the path | The session runs with the stream output. The result keeps each tool call in order, with its file or search, and the turns and tokens of the session. | `parseFindStream` and `stepsOf` in [map-find.mjs](../src/ui/map-find.mjs) |
| 4. Refactor with evidence | **Copy refactor prompt** adds the four principles, a guide to the causes, what the trials showed, the size of the entry files, and the evidence of each failed or slow question. | `refactorEvidence` in [structure-verdict.mjs](../src/ui/structure-verdict.mjs), `refactorPrompt` in [map-versions.js](../src/ui/page/map-versions.js) |
| 5. Save the new version | The agent of the owner edits the project. The owner reviews the files and saves a child version. | [map-versions.mjs](../src/ui/map-versions.mjs) |
| 6. Compare | Run the questions on the child. The side-by-side view shows the verdict. | `compareVersions` in [structure-verdict.mjs](../src/ui/structure-verdict.mjs) |

## The evidence for the refactor

For each question that is not held out, and that was missed, found in another file, or found with more than 4 tool calls, the prompt gets:

- the question and its result, with the tool calls and the tokens,
- the right files (the files that hold the reference text in this version),
- the file that the agent cited,
- the path of the agent: each file it read and each search, in order.

The missed questions are first, then the questions with the most tool calls, because the trials found the gain there. The prompt also gives the size of each entry file of the version in characters, and asks to keep each one at that size or smaller.

No code gives a question a cause. The AI of the refactor reads the evidence and decides. The prompt has this guide:

| Cause | What the path shows |
| --- | --- |
| Unreachable | No link goes to the right file, and the agent did not open it. |
| Wandered | The agent opened many files or searched many times before the right file. |
| Split | The facts of the question are in two or more files. |
| Conflicting | The agent read an old or different value first, or cited another file. |
| Buried | The agent opened the right file, but the fact is far down in it. |

## The four principles

Each principle comes from how an agent finds information. The refactor uses them as defaults. The benchmark decides. When a version breaks a principle and still wins, the version is correct.

1. **Link every file.** The agent starts at the entry files and follows the links. It finds a file without a link only by a lucky search.
2. **Name files after the task.** The agent searches with the words of its task. It finds "deploy.md". It does not find "notes-nov.md".
3. **Give each fact one home.** With two homes, the agent can read the old value first and stop there.
4. **Put the important text first.** The agent reads the index of a folder and the start of a file. It can miss a fact far down in a long file.

The AI decides all other things: the number of folders, the depth, and the names.

## What the trials add to the principles

Four refactors ran with the first prompt. Two came out better and two did not ([file-structure-trials.md](file-structure-trials.md), "Why two refactors were better and two were not"). The prompt now gives the refactor what they showed (`LESSONS` in [structure-verdict.mjs](../src/ui/structure-verdict.mjs)), and the page text of the prompt asks for the same:

1. The gain is in a few questions: the missed ones and the ones with the most tool calls. Work on them first.
2. Fix such a question with one short guide for its task. The guide holds the answer itself, and its name has the words of the task. A list of links is not a guide.
3. Give the guide one line in an entry file, and do not point from an entry file at a long file with many topics.
4. Do not make an entry file longer. Every session reads it in full, and its text is paid again on every later turn.
5. Leave the files of the fast questions in place.
6. One home for a fact matters where the other file holds an old or different value. It does not make the search shorter.
7. Move text with its own words, so that a fact does not change and code can still check it.
8. List missing content for the owner. Do not write it from a guess.

The prompt no longer asks to design a new file tree, or to rewrite the moved text as one new explanation.

## The verdict

The verdict compares a version with its parent, on the find questions that are graded on both versions. One run for each question is enough, because a large restructuring must show a difference larger than the noise.

The noise is what two runs of the same version differ by. It is measured on bjjgym ([file-structure-trials.md](file-structure-trials.md), "Noise"): 0 questions changed between passed and not passed, and the token total of a set changed by up to 16%. A difference inside the noise is "not better".

The 0 holds for the questions that code grades. When no file holds the reference quote and the judge grades, two runs of the same version can differ: in trial 8, 2 of 75 pairs of results went from passed to missed with no change in the files. The rule did not change. A reader must know that a gain of one judged question is inside that noise.

1. Found and found in another file count as passed.
2. The new version is better when it passes more questions, by more than the noise of the found count (0 questions).
3. It is also better when it passes at least as many questions and uses at most 68% of the tokens. That is a cut of two times the token noise, because the noise comes from only 3 pairs of runs.
4. Else the new version is not better.
5. The verdict also counts the problem questions: a question that was missed, or that passed with more than 4 tool calls. It gives how many the old version had, how many the new version has, how many were fixed and how many are new, with the held-out questions apart (`problems`, `heldOutProblems`). This line decides nothing. It is there because a real agent with a question finds the text in almost any structure, so the found count alone seldom shows a structure problem. Its noise is 1 to 4 questions between two runs of the same version.
6. The view shows the held-out questions, the questions that got worse, and the questions that could not be compared, each on its own line. The verdict also holds the noise and the token share it used (`noise`, `cheaperAt`).

## When to refactor, and how to read the result

This is how to use the method on a project, after trial 8 ([file-structure-trials.md](file-structure-trials.md)).

1. Restart the dashboard after an update of context-health. A dashboard that runs since before the update gives the old prompt.
2. Save a version of the documents of today, and run the find questions on it.
3. Open **Refactor context**, then **Read prompt**, and read the evidence at the end. Refactor when it lists missed questions, or questions with 8 or more tool calls. When every question was found in a few tool calls, do not refactor: there is nothing to win, and trial 6 showed that such a refactor only costs tokens.
4. Paste the prompt into the project agent, on a new branch. The agent shows its plan and waits for the approval.
5. Review the lines that the agent took out of the entry file. It must keep the file at its size, so it removes lines when it adds one.
6. **Review file changes**, **Save new version**, and run the questions on the new version.
7. Trust two things in the verdict: no question got worse, and a token cut of 30% or more. Do not trust a gain of one question when the judge graded it, because two runs of the same version can differ by that much.
8. Read the list of missing content in the last reply of the agent. It names the facts that no file holds. Only the owner can write them, and a missed question often needs them more than a new structure.

One run of the questions is enough when the token cut is clear. Run a second time when the verdict rests on one question.

## What we accept

- When no file of a version holds the reference quote (a refactor rewrote it, or the version is older than the question), code cannot grade the find. If the agent cited real text, the judge checks the reference points against the files the agent read, the cited file first. It never sees a file the agent did not read. A pass is "found (judged)". A cited old value is "missed". A contradiction that is not the old value is "needs review": after a refactor that corrects a stale rule, the reference itself can be wrong, so a person decides. The verdict leaves these questions out and lists them. "Found (judged)" is looser than a code check: it means the agent cited a file and read the files that hold the answer.
- The structure benchmark uses its latest file check for the same question and file revisions. A later information check stays in the log and leaves this comparison available.
- `POST map-regrade` grades a saved find result again with the code of today, with no new agent session. Use it after a change to the grading.
- Find mode does not see the outdated version. An agent that cites the old value shows as "found in another file", and the evidence shows the file that it cited.
- A structure can become better only for the questions that we have. The held-out questions are a light check only.
- There is no single best structure. We can only compare a small number of versions.
- After a refactor, the real sessions are about different tasks. They give a signal, not a proof.
- A good structure becomes worse with time, as new facts go to the wrong place. One refactor does not solve this.

## The checks

- [e2e-file-structure.test.mjs](../test/e2e-file-structure.test.mjs) lists 43 ways that this can fail. It makes a project with one known problem for each question: an old value, a long chain of links, a fact far down a long file, and a file without a link. It runs the questions, reads the evidence, saves a good and a bad refactor, and checks both verdicts. It also saves three versions that keep every result and change only the tokens, to check the noise rule. Then it imports a generator trial. It writes `out/e2e-file-structure/verdict.json`.
- [fake-structure-agent.mjs](../test/fake-structure-agent.mjs) acts as Claude Code in that check. It makes no model call, and its results change with the structure: it follows the links from the entry files, it prefers a link with a word of its task, Read gives it at most 2000 lines, it searches one time with Grep, and it stops after 10 tool calls.
- The real trials are in [file-structure-trials.md](file-structure-trials.md). [structure-real-trial.mjs](../test/structure-real-trial.mjs) runs them through the API of the dashboard. Its `prompt` step saves the refactor prompt as the dashboard gives it, and its `sets` step prints the verdict for one set of questions, with the held-out questions apart and with the split of the tokens.
- A real find session on the bjjgym trial files (2026-11-29) found the right file in 5 turns, 7 seconds and 0.06 dollars, with its 4 tool calls in the result.
