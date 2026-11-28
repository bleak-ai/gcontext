# The paths in the state folder

The state folder of a handbook is `~/.gcontext/<name>/` on the server.

| Path in the state folder | What it holds |
| --- | --- |
| `agents/<agent>.json` | The register of one agent: [The agent file](agent-file.md). |
| `seen/<agent>.json` | The last time and the count of each kind of call of the agent: [agents/contract/seen.md](../../agents/contract/seen.md). |
| `records/projects/<project key>/<session>.jsonl` | The Claude Code records that the agents send. |
| `text/<session>.json` | The texts that agents send, one session package with one part each. |
| `inbox/<session>.json` | The session packages of a handbook with the reader `package`. |
| `ready/`, `ready/done/` | The ready marks of automatic capture, and the ended ones with their result. |
| `changes/<id>/` | The direct changes with the files before and after: [agents/door/direct-changes/](../../agents/door/direct-changes/index.md). |
| `load/` | The read events and the saved settings of the load. |

For the whole server, `<data folder>/.server/` holds the waiting list and the files of the login.

## Did a session arrive?

Compare the size of `~/.claude/projects/<project key>/<session>.jsonl` on the machine of the agent with the file in `records/projects/<project key>/` on the server. They must be equal, except for a half last line.

Code: `src/gateway/agents/presets.ts`, `src/gateway/server/records.ts`, `src/gateway/server/text.ts`.
