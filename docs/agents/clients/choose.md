# Choose a way to connect an agent

| The agent | Client | How it reads | How it sends | Its file |
| --- | --- | --- | --- | --- |
| Claude Code, handbook on a server | `claude-code`, the plugin (main way) or `gcontext connect` | root guide at the start, then the gcontext tools | the record of the session after each answer, by hooks | [claude-code/](../claude-code/index.md) |
| Claude Code, handbook on this machine | none: the hooks of `gcontext init` or `gcontext load --on` | root guide at the start, then the Read tool | the reader reads the transcripts of Claude Code | [claude-code/local/](../claude-code/local/index.md) |
| claude.ai on the web or the phone | `connector` | the gcontext tools, through the public address | the tool `report` | [chat/](../chat/index.md) |
| Any chat app | `chat-copy` | you paste the handbook | you paste the report of the chat | [chat/](../chat/index.md) |
| A script, or any program | `curl` | it does not (or through the door, with plain HTTP) | `POST /text` | [contract/](../contract/index.md), [clients/curl/](../../../clients/curl/README.md) |
| A tool with whole sessions | none: the reader `package` | it does not | session packages | [contract/package/](../contract/package/index.md) |
| Codex, pi | no reader yet | a block in `AGENTS.md` | as packages or text | [other-agents.md](other-agents.md) |

The catalogue is the folders of `clients/`. Your own client can have any name: the Agents tab then shows its calls by what it does. To add a client to the catalogue, see [write-a-client/](../write-a-client/index.md).

A reader is not a client. A handbook with no agent shows the card of its reader on the Agents tab: "Package inbox" for the reader `package`, and "Claude Code, local folder" for a handbook of `gcontext init` on one machine. These two come from the core.

The model runner answers the model calls of gcontext. It does not have to be the agent that works with the handbook: [capture/models/](../../capture/models/index.md).
