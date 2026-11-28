# Which commands make model calls

| Command | Calls |
| --- | --- |
| `npm run check`, each `e2e:*` script, `e2e -- --stub` | None |
| `gcontext build <name>` with the default index by code | None: code and local embedding |
| `gcontext build` with `"factIndex": "claude"` | Claude. `--dry` makes none |
| `npm run e2e -- --record` | Claude |
| `npm run check:setup-real-host -- --approved` | Claude and Codex: up to six calls, the setup on a real Mac with both signed-in agents |
| `gcontext capture`, `preanalyse`, a viewer click on Capture, Preanalyse, Ask, Ask why, Generate | Yes, for the mode and the click ([modes](../../capture/modes/index.md)) |
