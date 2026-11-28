# Which door an agent gets

The server has three addresses of the MCP door:

| Address | Who |
| --- | --- |
| `/mcp/<name>/<agent>` | one registered agent. The server logs its reads. |
| `/mcp/<name>` | a project of an earlier `connect`. It still works, the server does not know who reads, and it never changes a file. |
| `/mcp/project` with the header `x-gcontext-project` | the plugin. The server finds the agent whose project is the folder or contains it, the longest first. A folder with no agent gets an empty tool list, so Claude sees no gcontext tool there. |

An agent with its Read off gets no instructions and no read tool ("could we completely disable the mcp?"). The door still starts, so the client shows no failed server.
