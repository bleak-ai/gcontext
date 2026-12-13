# The waiting list of a step

An agent that knows only the server, for example the Claude Code plugin, cannot register itself with a handbook. Its server.ts keeps the agents that did the steps and wait for a handbook, and the step with `list` shows them. The page asks the `list` address every 2 seconds. The answer is:

```json
{"waiting": [{"project": "/Users/me/code/myproject", "machine": "macbook", "first": "2026-11-13T10:00:00.000Z", "last": "2026-11-13T10:00:08.000Z"}]}
```

| Field of an item | Value |
| --- | --- |
| `project` | The project folder on the machine of the agent, an absolute path. It is the key of the item. |
| `machine` | The name of the machine. |
| `last` | When the agent last asked, as an ISO time. The page shows "opened 8 seconds ago". |
| `first` | Optional. When the agent first asked. |

The page shows each item with an agent name field (the machine and the folder name, for example `macbook-myproject`), a button **Connect to <handbook>**, and a quiet button **Ignore**. Connect is the register, `POST /agents/<name>` with the ID of the field, the client, `"does": "both"`, and, for a client of the session type `claude-code-record`, `"project"`. Ignore posts `{"project": <the folder>}` to the `ignore` address. After Connect, the page opens the Test of the new agent. The list should leave out a folder that has an agent now, so Connect takes the item off; the Claude Code client does that with the tool `projectAgent`.
