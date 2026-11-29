# How AI-made benchmark questions are made, and what we learned

This page is about problem 1 of context-health: finding the questions that the context of a project must answer, and the facts that a good answer must give. [File structure method](file-structure-method.md) uses these questions to compare structures.

## The goal

The context goes from less to more in depth. A good context lets an agent find everything it needs to continue the project, every time and quickly. So the questions test coverage, not one hard case: every main part, every level from overview to detail, and the work that the owner really does.

## How it works

- [Question generator](../src/ui/map-generator.mjs) writes the saved files of a version to a folder and runs one read-only agent there (`claude -p` with only Read, Grep and Glob, `--restricted`, `--safe-mode`). The agent also gets the folder list, the overview files, and a summary of past sessions: the kinds of work, the owner's goals and corrections.
- Code checks each question: the quote is really in its source, the source is not an entry file, and a "not in the context yet" question quotes the owner's own words.
- Code checks the whole set: every part has an overview question, every kind of work seen twice has a question, the top kinds of work have a question that explains how the work is done, at least 2 system questions, an outcome for every correction, and fewer than half "Can I...?" questions. When a rule is missed, one repair run adds or drops questions.
- [Judge](../src/ui/map-judge.mjs) grades open answers. The model says which reference points the answer has, and if it contradicts the reference or gives the outdated state. Code decides the pass.
- [Benchmark](../src/ui/map-benchmark.mjs) runs a question with `grading: "judge"` as an open answer with a quote. It flags an answer cited from a file outside the accepted sources, and records the route of each read (link, search or guess).
- [Find mode](../src/ui/map-find.mjs) is the cheap way to compare versions: one short read-only agent session per question, that only finds the file and an exact quote. Code grades it against the reference quote of the question in that version (found, found in another file, missed, or not in the context), so no judge is needed. Its effort is what Claude Code reports: turns, tokens, time and cost.
- [Real trial](../test/questions-real-trial.mjs) runs it on saved data: `probe`, `generate`, `find` on a few questions and one or more versions, and `run` for judged answers when the answer itself must be graded.
- [Judged questions check](../test/e2e-judged-questions.test.mjs) proves the confinement, the set checks, the repair and every judge case with the fake Claude. It saves `out/e2e-judged-questions/evidence.json`.

## What we learned from the bjjgym trials

These come from three generator runs on bjjgym (194 files, 10 analysed sessions), each checked against the live repository.

1. Check the whole set, not only each question. All 79 questions had a real quote in a real file. The problems were all in the set: too many "Can I...?" questions, no overview questions, work with no question.
2. Code enforces structure, the instruction alone does not. Asking for overview questions in the instruction gave none. A code check with a repair run gave one for every part on the first try.
3. Left alone, the generator goes to detail files. Decision logs and how-to files hold short exact answers, so the upper levels go untested unless overview questions are required.
4. Define an overview by its links, not only its name. An overview is named like one, is reachable from the entry files in at most 2 links, and links to at least 2 files of its folder. The name alone also took the index of a prototype folder.
5. Sessions decide what matters, the documents decide the answer. Tag each question with the kind of work it serves, so that coverage can be counted. Sessions are biased to recent work, so use them for weight and wording, never as the source of the answer.
6. Past corrections give the most essential questions. A correction proves that an agent once got it wrong. When a correction disagrees with a document, record the conflict and keep the question.
7. Ask for the shape of the questions. Without it, 19 of 27 questions were "Can I X? No, because". Ask for overview, system, how, process, why, rule and state questions.
8. A real quote does not prove the answer. One answer quoted its source correctly but added a step that the source does not say. The judge grades against the points and the quote.
9. Checking the answers audits the context. No answer was false, but the checks found 4 places where the documents disagree with each other. Report them as fixes of the context.
10. Some questions expire. A question about the current plan or a freeze is true today and wrong next month. Check state questions again on each version, and build the stable core from rules, processes and overviews.
11. Let the AI review the questions and give the owner a summary. A person cannot mark 27 detailed questions. An AI review with a truth check against the repository works, and the owner reads the doubtful cases.
12. Runs are cheap, so run more than once. A run cost under 2 dollars and took about 5 minutes. Comparing runs shows what the generator ignores.
13. Test the flow with a few questions, not the full set. Six questions and one gap question on two bjjgym versions took 14 sessions, 37 seconds and 1.16 dollars in find mode. The first design (every lookup a new model call, a judge for every answer, repeats of everything, 26 questions) would have cost about 10 times more for the same answer. Add questions only when the flow works.
14. Grade where the agent looked, not how it writes. For the structure of the context, the question is whether the agent reaches the right place. Finding the file and a real quote is graded by code. A judge is only needed when the wording of the answer matters.
15. A fact found in another file is not a failure. It shows the fact lives in more than one place. In bjjgym, the stop of the timetable OCR is in the plan, the decision log and the SEO strategy.
