# The MCP door

The door is how an agent reads a handbook on a server: an MCP server over HTTP, one address for each agent, `POST /mcp/<name>/<agent>`. Claude Code has it as the MCP server `gcontext`. The call form, with a `curl` line, is in [contract/read.md](../contract/read.md).

In this folder:

- [tools.md](tools.md): list, read, search, report, and the writes, and what the door refuses
- [doors.md](doors.md): the three addresses, and how the server finds the agent
- [instructions.md](instructions.md): the text that tells the agent when to use the tools. Read it when an agent does not use the handbook
- [direct-changes/](direct-changes/index.md): the switch Change files directly, the write tools, the record, and Undo
