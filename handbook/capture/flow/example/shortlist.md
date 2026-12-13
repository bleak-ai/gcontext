# The example with shortlist

The session and the handbook of Lumen are in [index.md](index.md).

1. The reader gives the parts. The tool part is left out. Code scores four passages against `product/` and `design/`: role, confirmation, what the session read, closeness to the facts and to the keep line of the folder, minus the drop line. The best score, for the exchange about export and `product/`, is over the line, so the capture goes on. Up to 25 best passages go to Jev: here all of them, except messages of three words or fewer.
2. Jev answers question A: "does this passage contain lasting information that the handbook keeps?" The agent message is kept at 0.88. The answer "yes, and keep it that way" is asked with the agent message before it, because it has no subject alone. It is kept too. The question and the test run are dropped.
3. Jev answers question B for each kept passage: which folder, or none? `product/` at 0.96.
4. Jev pass 2 looks at both items together, in time order: the person's answer confirms the agent's fact, so one is `adds-fact` and the other is `supports`. Only `adds-fact` goes on.
5. Compare (Jev): does a file that the search returned need a change? `product/export.md` does, and the overall answer is update-existing. So code chooses that file, and Place is not asked.
6. Write (1 Claude call): it must cover the item, with one update of the old line "Lumen exports notes as CSV and PDF.". Code checks the answer in memory before any file changes.
7. You see `product/export.md` with one changed line, and Accept it. A session that only ran tests would stop at step 1 with no call, or after question A with one Jev call and no Claude call.
