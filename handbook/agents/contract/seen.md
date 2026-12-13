# What the server saw of an agent

The server keeps a log of the calls of each agent, in `~/.gcontext/<name>/seen/<agent>.json`: for each kind of call, the last time and the count. The Agents tab of the viewer shows it next to each call of the client. That is the proof that a client works, and the client needs no extra call for it.

| Kind | The calls |
| --- | --- |
| register | `POST /agents/<name>` |
| start | The start hook of a Claude Code agent of the plugin or of `gcontext connect`: `POST /hooks/<name>/<agent>` with `SessionStart`. |
| read | A `tools/call` of `list`, `read`, or `search` through `POST /mcp/<name>/<agent>` (or `POST /mcp/project` of the plugin). For a Claude Code agent, the read hook of the read tool (`PostToolUse`) counts its reads, and the door counts only its list and search. |
| send | `POST /text/<name>/<agent>`, `POST /records/<name>/<agent>`, and a call of the tool `report` of the door that passes. |

A refused call is not logged, and the status line is not logged. Before the first logged call, the tab takes the time of the agent file for the register, and the time of the newest record or text of the agent for the send.
