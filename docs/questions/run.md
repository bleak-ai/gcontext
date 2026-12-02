# How to run it

All commands run from the root of context-health, on a project that has a saved map version and a report (`out/<project>/report.json`). Each step except the check makes model calls with your Claude login. The output goes to `out/<project>/map-versions/question-trials/<time>/`.

For drafts you can review and save to the shared library, use **Generate from project** in the gcontext Dashboard or the [bench command](../../README.md#benchmarks-from-another-tool). The steps below write separate trial files.

1. Check that the agent is confined. One small Sonnet call, about $0.01. It must print three `true` values.

   ```text
   node test/questions-real-trial.mjs probe
   ```

2. Make the questions. One Opus agent run, plus one repair run when the set misses a rule. About $2 and 5 minutes on bjjgym.

   ```text
   node test/questions-real-trial.mjs generate --project bjjgym-813b6b --version "Docs organized by task"
   ```

   Read `questions.md` in the new folder. The set problems, if any are left, are at the top.

3. Compare versions in find mode. Pick a few question numbers from `questions.md`. One short Sonnet session per question and version, run in parallel. About $0.08 per session.

   ```text
   node test/questions-real-trial.mjs find --project bjjgym-813b6b --trial <folder> --questions 8,9,12 --version "Original map" --version "Docs organized by task"
   ```

   It writes `find-<time>.md` with one row per question.

4. Grade open answers, only when the wording of the answer matters. Up to 7 calls per question, plus a judge call.

   ```text
   node test/questions-real-trial.mjs run --project bjjgym-813b6b --trial <folder> --version "Docs organized by task" --repeats 1
   ```

The check with the fake Claude makes no model call:

```text
node --test test/e2e-judged-questions.test.mjs
```
