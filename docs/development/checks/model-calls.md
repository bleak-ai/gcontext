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
| An analysis with calls (Start, Check again, `context-health --intents`) | Also one call per run for the recurring intents of the project, after the goal groups. A run with the same moments as the last one makes none |
| On the project screen: the buttons that run tests (such as **Run the N tests with no result** and **Run all N tests on the files now** in Tests, **Run the other N tests on the draft** on the page of a test, **Test this version** and **Run the N tests not run yet** in Versions), and **Run this test** or **Run again** on an opened test | One Sonnet call per test with no result on the version, and the point check below, after a confirm that names the count. Run this test and Run again: 1 or 2 calls for that test only (the find call, and the point check below), also when it has a result (the new result replaces it) |
| The point check, in every run of tests from the project screen (`questions-run`, which sends `bench --points`) | One more call (the judge, Sonnet) for each answer that cites real text. An answer that cites nothing makes none. So a run of N tests makes up to 2N calls |
| On the project screen: **Suggest tests** when no draft waits for review (`tests-suggest --yes`, action `screen-tests-suggest`) | 1 or 2 model calls (Opus): the generator, and a repair run when the set needs it. When a draft for these files and this report waits, it opens the review and makes none |
| On an opened test: **Rewrite with AI** (`test-rewrite --yes`, action `screen-test-rewrite`) | 1 agent run (Sonnet), read-only, on a copy of the saved files. The other `test-edit` commands (the quote check, Save, Undo, Accept both files, the decision) make none |
| On an opened test: **Propose changes** (`test-fix --yes`, action `screen-test-fix`) | 1 agent run (Opus) in a copy of the saved files. It saves a draft version and changes no file of the project. **Copy a prompt** (`test-prompt`) makes none |
| On the project screen: **Ask an agent for a fix** | One agent run (Sonnet) in a copy of the project |
| On the project screen: **Check again** | Claude, through context-health: the new sessions (the analysis and one call for the intents) and the rule check, after a confirm that names the count of new sessions |
| On the project screen: Write the fix, a draft (Save as a draft), Compare, Use this version, the map of a version | None |
| The end of a Claude Code session in a project whose Dashboard updates by itself | Claude, through context-health: the sessions that wait and the follow-up calls. Turn this on by choosing **Analyze when a Claude Code session ends** before starting an analysis. Turn it off from the Dashboard. |
| `gcontext capture`, `preanalyse`, a viewer click on Capture, Preanalyse, Propose changes, Ask why, or Generate | Yes, for the mode and the click ([modes](../../capture/modes/index.md)) |
