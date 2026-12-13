# What runs on the server, and what on the machine of the agent

| Part | Where |
| --- | --- |
| The handbook folder, `rules.md`, `settings.json`, captures, proposals, fact index | the server |
| The session records | the server, in `<state folder>/records/projects/<project key>/` |
| The model calls of a capture | the server, with the `claude` login of the server |
| The viewer | the server, at the tailnet address, from any device on the tailnet |
| Claude Code and the project | the machine of the agent |
| The hooks and the MCP server `gcontext` of the project | the machine of the agent: [agents/claude-code/](../../agents/claude-code/index.md) |
