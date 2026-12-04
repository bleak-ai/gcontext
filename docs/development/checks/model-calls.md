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
| The end of a Claude Code session in a project whose Dashboard updates by itself | Claude, through context-health: the sessions that wait and the follow-up calls. Turn this on by choosing **Analyze when a Claude Code session ends** before starting an analysis. Turn it off from the Dashboard. |
| `gcontext capture`, `preanalyse`, a viewer click on Capture, Preanalyse, Propose changes, Ask why, or Generate | Yes, for the mode and the click ([modes](../../capture/modes/index.md)) |
