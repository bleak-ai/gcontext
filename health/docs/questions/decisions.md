# Decisions and their reasons

Each decision has its date, the reason and the evidence. Read the decision before you change the part. The trials are in [trials.md](trials.md).

## 1. The questions come from an AI that studies the project, not from code that samples files

2026-11-29. Code that picks one file per folder gave a list of facts, not questions that matter. The owner wanted what a teammate would ask to continue the project: why something is done this way, how to do X, the steps of a process, what is decided now. Only a model that reads the context and the sessions can find those.

## 2. Sessions decide what matters, the documents decide the answer

2026-11-29. Sessions show the real work and the owner's words, but they are biased to recent work and to what the agent happened to touch. So sessions give the weight (how often a kind of work came up) and the corrections. The reference answer and its quote always come from a document.

## 3. The generator is a read-only agent in a folder of saved files

2026-11-29. The context of a real project is too big for one model call (gcontext-framework has about 1.4 million characters). An agent can search and read like a person. It has only Read, Grep and Glob, and `--restricted` keeps them inside the folder. A probe proved it: a read of the parent folder and of `/etc/hosts` were both refused. `--safe-mode` keeps the saved `CLAUDE.md` from being loaded as instructions.

## 4. Code checks the whole set, and one repair run fixes it

2026-11-29. In run 2, the instruction asked for overview questions and the set had none. In run 3, a code check on the set (with a repair run when it fails) gave an overview question for every part on the first try. Every single question was valid in every run, so the problems were only visible on the set.

## 5. An overview is defined by its name and its links

2026-11-29. With the name alone (index, README), the index of a prototype folder counted as the overview of the gym page. With the links alone, decision logs and change logs counted too. Both together kept the 14 real overviews of bjjgym and dropped the prototype folders.

## 6. Every correction of the owner gets an outcome

2026-11-29. Corrections give the most essential questions, because each one proves that an agent got something wrong. In run 3 the generator dropped a correction that disagreed with a document. Now it must say for each one: a question, covered by another question, or not a lasting rule. A conflict with a document is written down, and is never a reason to leave the rule out.

## 7. A "system" kind of question

2026-11-29. After three runs, no question asked what the database holds, although extraction was the work that came up most (11 sessions). The system kind (what a component or a data store holds and how its pieces connect) and a code check for it gave the schema question in run 4.

## 8. Versions are compared in find mode, not with a judge

2026-11-29. The first plan graded open answers with a judge: about 26 questions, 2 versions, 2 repeats, a new model call for each lookup, and a judge call for each answer. That is about 10 to 15 dollars and 30 to 45 minutes. It grades how the agent writes, but the structure of the context is about where the agent looks. Find mode asks only for the file and a quote, and code grades it against the reference quote. The test took 37 seconds and 1.16 dollars. The judge stays in the code for when the wording of an answer matters.

## 9. A flow is tested with a few questions

2026-11-29. The owner: "we are not trying to have the perfect score, we want to test the flow, we can always add more questions". The first find run used 7 questions. More questions come when the flow works and a difference needs to be measured.

## 10. A real quote is checked sentence by sentence

2026-11-29. In the first find run, an agent cited the right file with real text, but its quote joined two lines of a list, so the exact match failed. Each sentence of the quote must be in the file.

## 11. A fact found in another file is not a failure

2026-11-29. "Found in another file" means a real quote from a file that does not hold the reference text. It shows that the fact lives in more than one place, which is a finding about the context. It is reported, not counted as missed.
