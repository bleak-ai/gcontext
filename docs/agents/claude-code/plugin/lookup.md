# How the plugin finds the handbook of a project

- The start hook asks `POST /hooks/where` with the project folder (`pwd -P`) and the machine (`hostname -s`), 2 seconds at most. The server answers with the agent whose project is that folder or contains it; the longest project wins, so a folder inside another connected folder goes to its own agent.
- The start keeps the answer for the session in `<TMPDIR>/gcontext-plugin-<session_id>` (the handbook and the agent, or `none`). The other hooks read only that file, so a server that hangs never slows a prompt. With no file, a hook asks once with 1 second.
- Then the hooks call the same addresses as `connect`: `/hooks/<name>/<agent>` and `/records/<name>/<agent>`.
- The MCP server of the plugin is `<server>/mcp/project` with the header `x-gcontext-project: ${PWD}`. Its read tool is `mcp__plugin_gcontext_gcontext__read`. In a project with no agent, it lists no tool.
- A folder that an agent of another handbook has gets 409: one folder goes to one handbook.
- The waiting list is for the whole server: `<data folder>/.server/claude-code-waiting.json`, up to 50 projects, the oldest out first. A project older than 30 days drops.
- Only the start hook prints a line, and only for: no server option, a project that is not connected, and a server that does not answer within 2 seconds.
