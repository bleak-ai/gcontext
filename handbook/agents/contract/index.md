# The contract of a client

A handbook on a server (`gcontext serve`, [server/setup/](../../server/setup/index.md)) takes in text from any agent. This folder holds the contract between the server and the agents: the register, the read, the send, and the trust. It is the reference for a person who writes a client or calls the server by hand.

- An **agent** is anything that works with AI and connects to gcontext, also a plain process. For example "Claude Code on the MacBook in myproject", or "my notes script".
- A **client** is a way to connect that follows these conventions. For example "Claude Code", "curl", or a script. Anyone can write one. gcontext does not install it.

An agent does three things with its client: it registers, it reads the handbook, and it sends text. How and when it does them is free. Each call is one HTTP request, so `curl` is enough. Why so little: "At the end of the day, this is just an [API] request to get something and another request to send the things" (the maintainer). An installer that does everything for the person was rejected, because too much happens in the background.

The base input of a handbook is **text**: the information ("it [is] the only thing we care about"). Two richer types stay as extras on top: the Claude Code record (`POST /records`, from a client of the session type `claude-code-record`, such as `claude-code`, [claude-code/](../claude-code/index.md)) and the session package (`PUT /packages`, a handbook with the reader `package`, [package/](package/index.md)).

The examples use a handbook `myproject` and an agent `notes-script`. Set the address of your server first:

```text
SERVER=https://example-host.TAILNET.ts.net
```

Four lines (register and remove an agent in [register.md](register.md), read in [read.md](read.md), send in [send/text.md](send/text.md)) are in `text` blocks. The proof `npm run e2e:text` runs them as written, in this order. Keep them, and put any other curl line in a `sh` block.

Code: `src/gateway/server/` and `src/gateway/agents/`.

In this folder:

- [register.md](register.md): make an agent, its fields, and remove it
- [read.md](read.md): the read call through the door, and what the door refuses
- [send/](send/index.md): send text, the tool `report`, and the ready mark
- [package/](package/index.md): the JSON file of one session, for a tool or a workflow
- [handbook/](handbook/index.md): read and save the rules, or remove a handbook
- [addresses.md](addresses.md): every address of the server in one table. Read it when a call gets 404
- [trust.md](trust.md): who can call what, on the tailnet and in public
- [seen.md](seen.md): the log of the calls of an agent, and which call counts as what
