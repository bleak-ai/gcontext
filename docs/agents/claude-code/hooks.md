# The hooks of Claude Code with a server handbook

The plugin and `gcontext connect` add these hooks. The hooks of a handbook on the same machine are in [local/](local/index.md).

| Setting | What it does |
| --- | --- |
| `SessionStart` | The server answers the start text: the rules of use and the root guide. In a new handbook with rules and no content, it answers the kickoff text. If the server does not answer in time (4 seconds with `connect`, 2 with the plugin), you get one line, and the session starts. |
| `UserPromptSubmit`, `PreCompact` | Marks the turn and the compaction for the read status. |
| `PostToolUse` of the read tool | A read of a handbook file shows in the read status. |
| `Stop`, `SessionEnd`, `PreCompact` (async) | Sends the raw record of the session. It waits 2 seconds first, because Claude Code writes the last answer after the hook starts. The send carries the ready mark of automatic capture: `ended`, `compacted`, or `count` after 100 new messages ([the ready marks](../../../clients/claude-code/README.md#the-ready-marks)). |
| `SessionStart`, `Stop` (the last hook, async) | The [handbook copy](copy/index.md). |
| `statusLine` (only `connect`) | Runs the prior status command first, then asks the server for the handbook reads, each second, for 1.5 seconds at most. Else it shows the last known text. It never shows an error. |

The start text is [clients/claude-code/prompts/index-at-start.md](../../../clients/claude-code/prompts/index-at-start.md). The start hook keeps the index, because Claude Code cuts MCP instructions at 4,096 characters. The rules of use: open the handbook with the tools, read the guide of a folder first, do not change the handbook, gcontext proposes the changes. Reason for the third: "I prefer that in general when a project implements gcontext, the handbook is not written manually by the agent".
