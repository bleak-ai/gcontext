# server.ts of a client

`server.ts` exports one function, `route(request, response, tools)`. The core calls it for every request whose address is the prefix of the client or under it. It answers with `response`, as a plain Node.js handler. An error that it throws gets the status of the error and its message as JSON: `{"error": "..."}`. A route that answers nothing gets 404.

The core gives it these tools, and only these. A new tool comes only when a client needs it.

| Tool | What it does |
| --- | --- |
| `handbookFiles(name)` | The text files of the handbook that the door shows (no exclude path, no hidden file, no link out), in path order, with their text. |
| `rules(name)` | The parsed lines of `rules.md`: `purpose`, `top`, `keep`, `drop`, `writing`. No `rules.md`: `undefined`. |
| `kickoffRules(name)` | The whole text of `rules.md` while the handbook was made by Start a handbook, has rules, and has no accepted capture. Else `undefined`. For the kickoff text at the start of a session. |
| `handbookVersion(name)` | The version of the files of `handbookFiles`, from their paths, sizes, and change times, and the exclude paths. It reads no file. |
| `agent(name, id, need)` | The check of an agent: registered, of this client, and it does `need` (`read` or `send`). Else it throws 404, 409, or 403. It gives `{id, label, does, copy, reads, sends}`: `copy` is the switch Copy in the project folder, `reads` and `sends` the switches Read and Write. A client whose agent calls by itself answers a quiet nothing when its flow is off, so the session of the agent shows no error: the hooks of `claude-code` answer `{}` with Read off. |
| `seen(name, agent, kind)` | The log of what the server saw: one call of the agent (`start`, `read`, or `send`). |
| `sameOrigin(request)` | `false` when the request has the Origin of another site. |
| `error(status, message)` | An error with an HTTP status, to throw. |
| `readBody(request, limit)` | The body of a request, up to `limit` bytes. Over it: 413. |
| `claudeCodeLoad(name, agent, start)` | For a client of the session type `claude-code-record`: the check of the agent, then a function that answers one Claude Code hook input with the load of the Claude Code reader of the core. `start` gives the start text of each load preset, by name. |
| `projectAgent(project)` | The agent of this client for a project folder, over all the handbooks of the server: the agent of the session type `claude-code-record` whose project is the folder or contains it, the longest project first. `{name, agent}`, or `undefined`. |
| `file(key)` | One JSON file of this client for the whole server, `<data folder>/.server/<client>-<key>.json`, with `read()` (`undefined` for a missing file) and `write(value)`. `key` is small letters, digits, and `-`. For example the waiting list of the Claude Code client. |

## No write for a handbook

`tools` has no write for a handbook. A client sends through the addresses of the core, for example `POST /text/<name>/<agent>` from its page. The type of `tools` is `ClientTools` in `src/gateway/agents/clients.ts`: `server.ts` imports only the type, so it never loads a second copy of the core.
