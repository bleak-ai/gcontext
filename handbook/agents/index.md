# Agents

This folder says how an agent connects to a handbook, reads it, and sends text to it, and what each switch of an agent does. An agent is anything that works with AI and connects to gcontext, also a plain process.

In this folder:

- [clients/](clients/index.md): all ways to connect an agent in one table, and why a client is made this way. Read it first
- [claude-code/](claude-code/index.md): connect Claude Code, its hooks, its copy of the handbook, and what breaks
- [chat/](chat/index.md): claude.ai, the phone, or any chat app
- [agents-tab/](agents-tab/index.md): the cards, the switches, and the test of the agents
- [door/](door/index.md): what an agent sees and may change through MCP, and Undo of a direct change
- [contract/](contract/index.md): the HTTP contract: register, read, send, rules, remove
- [write-a-client/](write-a-client/index.md): add or change a client

Where new information goes:

- What only one client does, call by call, goes in the README of that client (`clients/<id>/README.md`). The files here hold what a person sets up, the reasons, and the traps.
- A new HTTP address goes in the table of [contract/addresses.md](contract/addresses.md). An address of the public listener goes in [server/public/](../server/public/index.md).
- A new field of a client file goes in [write-a-client/client-file/](write-a-client/client-file/index.md).
- A new switch of an agent goes in the table of [agents-tab/switches.md](agents-tab/switches.md).
- A new tool of the door goes in [door/tools.md](door/tools.md). A new symptom of Claude Code goes in [claude-code/troubles.md](claude-code/troubles.md).
- How a session becomes a proposal goes in [../capture/](../capture/index.md). The server itself goes in [../server/](../server/index.md).
