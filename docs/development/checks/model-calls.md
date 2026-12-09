# Which commands make model calls

| Command | Calls |
| --- | --- |
| `npm run check`, each `e2e:*` script, `e2e -- --stub` | None |
| `gcontext build <name>` with the default index by code | None: code and local embedding |
| `gcontext build` with `"factIndex": "claude"` | Claude. `--dry` makes none |
| `npm run e2e -- --record` | Claude |
| `npm run check:setup-real-host -- --approved` | Claude and Codex: up to six calls, the setup on a real Mac with both signed-in agents |
| A viewer click on Start in the question of Analyze or of Run the follow-up calls on the Dashboard | Claude, through context-health. The estimate, Look at this project, and Check the files again make none |
| **Start** after **Generate from project** in Dashboard Benchmarks | One Opus run on your account, with a second run if the draft needs repair. The total spending cap is $30. The estimate, draft review, and saving selected questions make no model call. |
| An analysis with calls (Start, Retry, `context-health --intents`) | Also one call per run for the recurring intents of the project, after the goal groups. A run with the same moments as the last one makes none |
| On the project screen: the buttons that run tests (such as **Run the N tests with no result** and **Run all N tests on the files now** in Tests, **Run the other N tests on the draft** on the page of a test, **Test this version** and **Run the N tests not run yet** in Versions), and **Run this test** or **Run again** on an opened test | The control adds the call ranges for the due tests. One complete information test takes two Sonnet calls. A missing expectation takes zero. A manual phrase or file question takes 1 to 7, an older judged question 1 to 8. |
| The project screen point check (`questions-run` sends `bench --information`) | One answer call and one judge call, even for an empty answer. A failed check is due again. A decision waits for the owner. The structure benchmark keeps its file check. |
| On the project screen: **Suggest tests** when no draft waits for review (`tests-suggest --yes`, action `screen-tests-suggest`) | 1 or 2 model calls (Opus): the generator, and a repair run when the set needs it. When a draft for these files and this report waits, it opens the review and makes none |
| On an opened test: **Rewrite with AI** (`test-rewrite --yes`, action `screen-test-rewrite`) | 1 agent run (Sonnet), read-only, on a copy of the saved files. The other `test-edit` commands (the quote check, Save, Undo, Accept both files, the decision) make none |
| On an opened test: **Propose changes** (`test-fix --yes`, action `screen-test-fix`) | 1 agent run (Opus) in a copy of the saved files. It saves a draft version and changes no file of the project. **Copy a prompt** (`test-prompt`) makes none |
| On the project screen, in the fix of a problem: **Ask the AI to rewrite it** (`problem-rewrite --yes`, action `screen-problem-rewrite`) | 1 model call (the setting `intentsModel`, default Sonnet). Apply, Undo, Send as a proposal and Not a problem make none |
| On the project screen: **Ask an agent for a fix** | One agent run (Sonnet) in a copy of the project |
| A finished session, or **Retry** after its check stops | Claude, through context-health: the sessions that wait (the analysis and one call for the intents), the rule check, and the told check (one Sonnet call per 40 later messages of a session, then one more call only when the user told a fact). A session whose input did not change makes no call again. A stopped check tries at most three times for one trigger |
| `context-health told --yes <folder>` | The told check alone, on the same sessions as the automatic check. Without `--yes`, and `context-health problem-facts`, make none |
| On the project screen: opening Problems, a row, its proof or its fix, Apply and Undo of a problem, Send as a proposal, Write the fix, a draft (Save as a draft), Compare, Use this version, the map of a version | None |
| The end of a Claude Code session in a project whose automatic check is on | Claude, through context-health: only the finished sessions that wait and the follow-up calls. A session that is still growing waits. The check records the total calls and the model. Turn this on or off from the project screen. |
| `gcontext capture`, `preanalyse`, a viewer click on Capture, Preanalyse, Propose changes, Ask why, or Generate | Yes, for the mode and the click ([modes](../../capture/modes/index.md)) |
