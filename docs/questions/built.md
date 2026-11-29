# What is built

The parts, in the order a run uses them. The reasons are in [decisions.md](decisions.md).

| Part | What it does | Where |
| --- | --- | --- |
| Saved files as a folder | Writes the saved files of a map version to a folder, and refuses a path that would leave it. | `writeSnapshotFolder` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Read-only agent run | Runs `claude -p` in that folder with only Read, Grep and Glob, `--restricted`, `--safe-mode`, `--permission-prompts none` and a spending cap. | `AGENT_ARGS` in [map-generator.mjs](../../src/ui/map-generator.mjs), `requestMapModel` in [map-benchmark.mjs](../../src/ui/map-benchmark.mjs) |
| Session summary | Builds, by code, what the owner worked on and corrected from the project report: the kinds of work with how often they came up, their goals, the files they needed, and the corrections in the owner's words. | `sessionSummary` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Overview list | Finds the overview files of a version: named index, README or overview, reachable from the entry files in at most 2 links, linking to at least 2 files of their own folder, and never in a history or archive folder. | `overviewFiles` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Generator | One agent run with the generator instruction. It writes the questions, each with a kind, a part, the work it serves, a reference answer, 1 to 4 points, an exact quote, its source, and an outcome for every correction. | `GENERATOR_INSTRUCTIONS`, `generateAgentQuestions` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Checks of each question | The quote is in its source, the source is not an entry file, a gap question quotes the owner's words, no duplicate. | `checkQuestions` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Checks of the whole set | Every part has an overview question, every kind of work seen twice has a question, the top 3 have one that explains how the work is done, at least 2 system questions, an outcome for every correction, fewer than half "Can I...?" questions. | `checkSet` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Repair run | When the set misses a rule, one more agent run gets the problems and only adds or drops questions. | `REPAIR_INSTRUCTIONS` in [map-generator.mjs](../../src/ui/map-generator.mjs) |
| Find mode | One short agent session per question that only finds the file and an exact quote. Code grades it: found, found in another file, missed, or not in the context. When no file holds the reference quote any more, the judge checks the cited text: found (judged) or missed. | [map-find.mjs](../../src/ui/map-find.mjs) |
| Judged answers | For a question with `grading: "judge"`, the benchmark asks for an open answer with a quote, and a judge model says which points it has. Code decides the pass. | [map-judge.mjs](../../src/ui/map-judge.mjs), [map-benchmark.mjs](../../src/ui/map-benchmark.mjs) |
| Cited file and route | Every benchmark answer is flagged when it cites a file outside the accepted sources, and every read records how the agent got the path: link, search or guess. | `citedOther` and `routeOf` in [map-benchmark.mjs](../../src/ui/map-benchmark.mjs) |
| Real trial | The commands that run it on saved data: `probe`, `generate`, `find` and `run`. See [run.md](run.md). | [questions-real-trial.mjs](../../test/questions-real-trial.mjs) |
| Check with the fake Claude | Proves the confinement, the set checks, the repair, every judge case and the find grading with no model call. Saves `out/e2e-judged-questions/evidence.json`. | [e2e-judged-questions.test.mjs](../../test/e2e-judged-questions.test.mjs), [fake-claude.mjs](../../test/fake-claude.mjs) |

In the dashboard: find mode runs for a question with a reference quote, and its results show next to each version ([file-structure-method.md](../file-structure-method.md)). Not built yet: the generator and the review of its questions in the dashboard. The trial files live in `out/<project>/map-versions/question-trials/`, not in the database.
