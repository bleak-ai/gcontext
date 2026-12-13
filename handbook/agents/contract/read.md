# Read the handbook through the door by HTTP

An agent reads through the MCP door, with its name in the address: `POST /mcp/<name>/<agent>`. It speaks JSON-RPC 2.0, and each request stands alone: no session, no `initialize` first. Call `tools/call` with one of three tools to read.

```text
curl -X POST "$SERVER/mcp/myproject/notes-script" \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read","arguments":{"path":"index.md"}}}'
```

The `accept` header must name both types. The text of the answer is in `result.content[0].text`. Its first line names the file and its lines:

```text
index.md: lines 1-5 of 5

# myproject
...
```

| Tool | Arguments | What it gives |
| --- | --- | --- |
| `list` | `folder`, optional: the root by default | The guide `index.md` first, then the folders and the files. |
| `read` | `path`, and optional `offset` and `limit` (up to 2000 lines) | The lines of one file. |
| `search` | `words` | The lines that hold all the words, as `path:line: text`. |

The door of an agent of a client that declares `doorSend` ([The declared fields](../write-a-client/client-file/declared.md)) has a fourth tool, `report`, when the agent sends and the handbook has no `evidence`. It is the text send, as a tool: see [Send with the tool report](send/report.md).

The door refuses `..`, an absolute path, a hidden file, a link that leads out of the handbook, and the `exclude` paths of `settings.json`. It checks the register: an agent that did not register gets 404 with the register line. For an agent with its Read off (`"does": "send"` or `"none"`), the door still starts, so the client shows no failed server. It gives no instructions, and `tools/list` has no read tool and no write tool: only `report`, when the agent sends through it. A direct call of another tool answers a tool error: "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab." `POST /mcp/<name>`, with no agent, still answers, for the agents of an earlier `gcontext connect`; there the server does not know who reads. There is no plain read address without MCP.

## The write tools

The door also has four write tools: `write`, `edit`, `move`, and `remove`. They change files only for an agent with the switch Change files directly. See [door/direct-changes.md](../door/direct-changes/index.md).
