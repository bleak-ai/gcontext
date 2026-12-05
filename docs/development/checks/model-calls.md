# Which commands make model calls

| Command | Calls |
| --- | --- |
| `npm run check`, each `e2e:*` script, `e2e -- --stub` | None |
| `gcontext build <name>` with the default index by code | None: code and local embedding |
| `gcontext build` with `"factIndex": "claude"` | Claude. `--dry` makes none |
| `npm run e2e -- --record` | Claude |
| `npm run check:setup-real-host -- --approved` | Claude and Codex: up to six calls, the setup on a real Mac with both signed-in agents |
| A viewer click on Start in the question of Analyze or of Run the follow-up calls on the Dashboard | Claude, through context-health. The estimate, Look at this project, and Check the files again make none |
| **Start** after **Generate from project** in Dashboard Benchmarks | One Opus run on your account, with a second run if the draft needs repair. The total spending cap is $30. The estimate, draft review, and saving selected questions are free. |
| An analysis with calls (Start, Check again, `context-health --intents`) | Also one call per run for the recurring intents of the project, after the goal groups. A run with the same moments as the last one makes none |
| On the project screen: the buttons that run tests (such as **Run all N tests**, **Run the test**, **Run the N tests not run yet** in Tests, and **Test this version** in Versions), and **Run this test** or **Run again** on an opened test | One Sonnet call per test with no result on the version, after a confirm that names the count. Run this test and Run again: one call for that test only, also when it has a result (the new result replaces it) |
| On the project screen: **Ask an agent for a fix** | One agent run (Sonnet) in a copy of the project |
| On the project screen: **Check again** | Claude, through context-health: the new sessions (the analysis and one call for the intents) and the rule check, after a confirm that names the count of new sessions |
| On the project screen: Suggest tests, Write the fix, a draft (Save as a draft), Compare, Use this version, the map of a version | None |
| The end of a Claude Code session in a project whose Dashboard updates by itself | Claude, through context-health: the sessions that wait and the follow-up calls. Turn this on by choosing **Analyze when a Claude Code session ends** before starting an analysis. Turn it off from the Dashboard. |
| `gcontext capture`, `preanalyse`, a viewer click on Capture, Preanalyse, Propose changes, Ask why, or Generate | Yes, for the mode and the click ([modes](../../capture/modes/index.md)) |
