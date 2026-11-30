# Learnings for any project

These hold beyond bjjgym. Each one comes from a trial in [trials.md](trials.md). The decisions that apply them are in [decisions.md](decisions.md).

## Making the questions

1. Check the whole set, not only each question. All 79 questions of runs 1 to 3 had a real quote in a real file. The problems were all in the set: too many "Can I...?" questions, no overview questions, work with no question.
2. Code enforces structure, the instruction alone does not. Asking for overview questions gave none. A code check with a repair run gave one for every part on the first try.
3. Left alone, the generator goes to detail files. Decision logs and how-to files hold short exact answers, so the upper levels go untested unless overview questions are required.
4. Define an overview by its name and its links. The name alone also takes the index of a prototype folder, and the links alone also take change logs.
5. Sessions decide what matters, the documents decide the answer. Tag each question with the kind of work it serves, so that coverage can be counted.
6. Past corrections give the most essential questions. When a correction disagrees with a document, write down the conflict and keep the question.
7. Ask for the shape of the questions. Without it, 19 of 27 questions were "Can I X? No, because". Ask for overview, system, how, process, why, rule and state questions.
8. Some questions expire. A question about the current plan is true today and wrong next month. Check state questions again on each version, and build the stable core from rules, processes and overviews.
9. Code can check that a decision exists, not that it is right. Every correction got an outcome, but one "covered" pointed to a question about another rule.

## Checking the questions

10. A real quote does not prove the answer. One answer quoted its source correctly but added a step that the source does not say.
11. Checking the answers audits the context. No answer was false, but the checks found 4 places where the documents disagree with each other. Report them as fixes of the context.
12. Let the AI review the questions and give the owner a summary. A person cannot mark 27 detailed questions. The owner reads the summary and the doubtful cases.

## Testing a version

13. Test the flow with a few questions. 7 questions on 2 versions took 37 seconds and $1.16. The first design would have cost about 10 times more for the same answer.
14. Grade where the agent looked, not how it writes. For the structure of the context, the question is whether the agent reaches the right place. Code can grade a file and a real quote. A judge is only needed when the wording matters.
15. A fact found in another file is not a failure. It shows the fact lives in more than one place.
16. Runs are cheap, so run more than once before you trust a difference. One run cannot tell apart two versions that differ by a few turns.
17. Questions from the generator pass on the version they come from. The generator finds its quotes by reading that version, so the find agent finds them too. With such questions a refactor can only win on tokens. To see failures, test a version with questions made from a newer version (learnings 22 and 26).
18. A refactor that follows "give each fact one home" deletes or rewrites reference quotes, and an older version lacks the quotes of newer questions. Code then cannot grade the question, so a judge has to, or the verdict loses the questions it most needs.
19. The judge must see what the agent read, not only the lines around the quote. A point often sits in the entry file or in the next section.
20. After a refactor, the reference can be the stale side. In the second bjjgym trial the refactor fixed an old warning that the reference still held. A contradiction that is not the known old value needs a person, not a "missed".
21. Measure the noise before you set a rule. Two runs of the same version never changed a question between passed and not passed (0 of 107), but the token total of 18 questions moved by up to 16%, and one question alone by up to 2.4 times. A token rule needs a margin above that.
22. With a question in its hands, the agent finds the text in any structure. Questions from the files of real sessions passed 49 of 49, and a structure with no working link and no file name with meaning still passed 78 of 78, for 30% more tokens. The found count shows missing content, not a bad structure. The cost of finding shows the structure.
23. Run the control. A refactor that is bad on purpose must come out "not better". It also shows how small the signal is next to the noise.
24. Keep the reference quotes away from the refactor. On gcontext-framework the refactor agent read them in a saved state file to keep exact words. The held-out questions are the only clean line then.
25. Count the slow questions, with the fixed and the new ones apart. When nothing is missed, the questions that pass with many tool calls are the problems. A refactor can fix 6 and make 8 new ones, and only both numbers show that nothing was won. Two runs of the same version already move this count by 1 to 4.
26. Questions from a newer version do fail on an older one, and the failures split in two kinds. On bjjgym, 3 of 5 missed answers were in the old documents in parts, and a refactor fixed them by bringing the parts together. 2 needed content that was not there. The refactor agent must say which is which, and must not fill a gap with an invented fact.
27. A refactor wins with a short guide, and loses with routing text. Of four refactors, the two better ones wrote guides of under 120 lines for tasks whose facts were in several files, and gave each one line in the entry file. The two others added a task list to the entry file and pointers into long files. The agent then read the long file and searched after it (searches 466k to 286k tokens, reads 214k to 366k).
28. Count what every session pays. The entry file is read by every question, and its text is paid again on every later turn. On gcontext-framework an entry file that grew from 3.3k to 11.4k bytes cost more tokens than a 9% cut in tool calls saved. Give the refactor the size of the entry files and ask it to keep them.
29. Test a prompt with more than one refactor. Three agents with the same prompt and the same evidence made the same kind of change, and still fixed 1, 1 and 2 failures. One refactor cannot tell a good prompt from a lucky agent.
30. When the judge grades, the found count has noise. In 75 pairs of runs on judged questions, 2 went from passed to missed with no change in the files. On questions that code grades, 0 of 234 pairs changed. A gain of one judged question is not a result. A token cut of 30% or more is.
31. A structure refactor cannot be asked to fix a question whose reference has a point that the old documents do not say in clear words. The agent reaches the new guide in 2 calls, and the judge still fails it. Such a question tests the content.
32. A size limit on the entry file makes the agent take lines out. All three agents kept the entry file at its size by removing lines, and one removed a command with a guardrail number. The owner must review what left the entry file, not only what came in.
33. Agents that work apart find the same gaps. Three refactor agents with no contact named the same missing commands, the same decision with no record and the same contradiction. The list of missing content in the last reply is a result of its own, and it is what the missed questions need.
