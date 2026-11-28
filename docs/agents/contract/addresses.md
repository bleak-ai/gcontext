# All addresses of the server

An address outside this table gets 404 with `{"error": "Unknown address."}`. An unknown handbook or agent gets 404. For an agent, the message gives the register line.

| Address | What it does |
| --- | --- |
| `/` and `/assets/` | The viewer: one page and its files. |
| `POST /agents/<name>`, `DELETE /agents/<name>/<agent>` | The register and the remove of one agent: [Register](register.md). |
| `POST /mcp/<name>/<agent>` | The MCP door for one agent that registered to read. The server logs its reads. |
| `POST /mcp/<name>` | The same door with no agent, for a project of an earlier `connect`. No log. |
| `POST /mcp/project` with the header `x-gcontext-project` | The door by project, for the plugin: [claude-code/plugin/lookup.md](../claude-code/plugin/lookup.md). |
| `POST /text/<name>/<agent>` | The text of one session: [Send](send/text.md). |
| `POST /records/<name>/<agent>` | The raw record of one Claude Code session. The server keeps whole lines only: a half last line waits for the next send. A send that holds less than the kept record changes nothing. |
| `PUT /packages/<name>/<session>` | One session package: [package/](package/index.md). |
| `GET /rules/<name>`, `PUT /rules/<name>` | The rules of a handbook: [The rules](handbook/rules.md). |
| `POST /hooks/<name>/<agent>` | One hook of the client `claude-code`: the load code of a local hook runs with the hook input. `?status` gives the text of the status line, `?copy=<version>` the files of the [handbook copy](../claude-code/copy/index.md). |
| `POST /hooks/where`, `GET /hooks/waiting`, `POST /hooks/ignore` | The plugin of `claude-code`: where a project folder goes, the waiting list, and Ignore. |
| `/<prefix>/...` | The addresses of any other client with a prefix in its client file, for example `/chat/<name>/<agent>/start` of `chat-copy`. |
| `DELETE /handbooks/<name>` | [Remove a handbook](handbook/remove.md). |

The public listener serves only the door of some agents and the login: [server/public/](../../server/public/index.md).
