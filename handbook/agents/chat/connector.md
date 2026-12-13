# The connector of claude.ai

claude.ai on the web and the Claude app on the phone reach a handbook through its public door. The server needs a [public address](../../server/public/index.md).

## Set it up

1. Agents tab of the handbook, Add agent, "Chat app, connector", Add. The card opens How it was set up.
2. Copy the connector address, `<public>/mcp/<name>/<agent>`.
3. In claude.ai on the web: Settings, Connectors, Add custom connector. Paste the address, Add, Connect. With the login on, a sign-in opens one time for each connector, and only the allowed emails pass. The phone app gets the connector too.
4. Turn on the connector in a chat. At the end, ask the chat to send a report.

## What to know

- One connector is one handbook and one agent. A handbook with no agent of this client has no public door. The person adds the agent on the page, because a chat on another site cannot register itself.
- `report` writes only a session, through the text send, with its limits. Its description holds the purpose and the keep and drop lines of `rules.md`, so the chat knows what to report. A handbook with `evidence` in `settings.json` has no `report`.
- In one chat, Claude can put handbook text next to the text of other connectors, and the reverse.
- claude.ai uses one MCP session for all chats of a connector, and the model does not carry a thread token reliably (seen 2026-10-19, not checked again). Do not build on one session for each chat.
- The phone is a place to read and to add, not a place for real work.
