# Chat apps

Two ways. The connector reads and reports by itself, and needs a public address. Copy and paste works with any chat and needs nothing. Both show on the Agents tab, Add agent. Both send a report that becomes a session in Sessions: nothing changes in the handbook before a proposal is accepted.

| | Connector | Copy and paste |
| --- | --- | --- |
| Client | `connector` | `chat-copy` |
| Works with | claude.ai on the web and the Claude app on the phone. Another app that takes a remote MCP connector needs its return address allowed | any chat app |
| Needs | the [public address](../../server/public/index.md) | nothing. Works on `gcontext viewer` too |
| Reads | the tools `list`, `read`, `search` of the door | you paste the handbook, up to 40,000 characters (`GCONTEXT_CHAT_BUDGET` changes it) |
| Sends | the tool `report`. Claude asks before it sends | you paste the report of the chat |
| Takes part in Direct changes | yes, with its switch | no |
| Full text | [clients/connector/](../../../clients/connector/README.md) | [clients/chat-copy/](../../../clients/chat-copy/README.md) |

Why both: copy and paste is for a person with no Claude Code ("the purpose is that in the final I can show this to" someone who does not code), and the first way must be the most simple: "if the people have to start downloading things is way too difficult". A handbook file to download was rejected. The connector came because "I don't want to copy and paste. It's very annoying".

In this folder:

- [connector.md](connector.md): claude.ai through the public door: the setup and its limits
- [copy-paste.md](copy-paste.md): any chat, with no connection: the steps, and the three addresses of `chat-copy`
