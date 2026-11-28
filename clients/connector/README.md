# Chat app, connector

A person works with a handbook in claude.ai on the web or in the Claude app on the phone. The person adds the handbook one time as a custom connector. Each chat with the connector on reads the handbook by itself, with the tools `list`, `read`, and `search`, and sends a report with the tool `report` when the person asks for it. No copy and paste. No model call of gcontext.

The server needs a public address first: the public listener of `gcontext serve`, behind a tunnel. See [manual/advanced/server.md](../../manual/advanced/server.md#the-public-listener).

## Use it

On the Agents tab of the handbook, in Add agent, pick "Chat app, connector". The name field starts with `claude-app`. Change it if you want, and click Add. The name is not a secret: each chat app signs in. The card of the agent then opens How it was set up, with three steps. They stay in the menu "⋯" of the card:

1. **Copy the connector address.** It is `<public>/mcp/<name>/<agent>`, with the public address of the server.
2. **Add the connector in claude.ai on the web.** Settings, Connectors, Add custom connector. Paste the address, click Add, then Connect. With the login on, a Google sign-in opens, one time for each connector. Only the allowed emails of the server pass. The Claude app on the phone gets the connector too.
3. **Turn on the connector in a chat.** The chat reads the handbook. At the end, ask it to send a report. Claude asks before it sends.

The report shows in Sessions, ready to capture. Nothing changes in the handbook before you accept a proposal.

The Test button of the block has two steps: ask the chat to read `index.md`, then ask it to call `report` with `test` true. A test writes nothing.

## Trust

- **What is public.** Only the door of the agents of this client, `POST /mcp/<name>/<agent>`, and with the login the OAuth addresses of the chat app, on the public listener. Every other address of the server, also the viewer, the register, and the text send, stays on the tailnet. The public listener answers the same 401 (with the login) or the same 404 (with no login) for an unknown handbook, an unknown agent, and an agent of another client, so it shows no name.
- **The login.** gcontext is the OAuth server for the chat app. The person signs in with Google (or another OpenID Connect provider), and only an email of `GCONTEXT_ALLOWED_EMAILS` passes. The chat app then gets a token for this one door: one handbook and one agent. The token lives 1 hour, its refresh token 30 days. The server keeps only hashes of them. To end the tokens of a connector, remove its agent on the Agents tab. See [manual/advanced/server.md](../../manual/advanced/server.md#the-public-listener).
- **With no login, the address is the secret.** With `GCONTEXT_PUBLIC_NO_LOGIN=1` and no login values, anyone with the address can read the handbook and send a report. That is why the agent name is a random name of 32 characters. Do not share the address. To end it, remove the agent on the Agents tab: the address then answers 404.
- **Cloudflare reads the traffic in clear.** The tunnel ends the TLS at Cloudflare, so Cloudflare sees each request and each answer: the handbook text that the chat reads, and each report.
- **A chat mixes connectors.** In one chat, Claude can put handbook text next to the text of other connectors, and the reverse.
- **report writes only to Sessions.** It goes through the text send of the conventions (`POST /text/<name>/<agent>`, [manual/advanced/conventions.md](../../manual/advanced/conventions.md)): the same size limit, a new session, and the same log. It writes no file of the handbook. Accept stays the gate: a person accepts each proposal.

## What it sends

- One text for each report: a new session in Sessions. The tool takes `text`, an optional `title`, an optional `id` (the same id and the same text make no second session), and an optional `test` (check only, writes nothing).
- A handbook with evidence in its `settings.json` takes no text, so its door has no `report`.
- The server logs each `list`, `read`, and `search` as `read`, and each `report` that passes as `send`.

## Files

- [client.json](client.json): the card, the calls, the three steps, and the declared fields `public` (the public listener serves the door of its agents) and `doorSend` (the door adds `report` for its agents that send).
- No `server.ts`: the door and `report` live in the core ([src/gateway/server/mcp.ts](../../src/gateway/server/mcp.ts)), and the public listener too ([src/gateway/server/public.ts](../../src/gateway/server/public.ts)).
- The proof is `npm run e2e:connector` ([tests/e2e/connector.ts](../../tests/e2e/connector.ts)).

[Write a client](../../manual/advanced/conventions.md#write-a-client) says what each file and field does.
