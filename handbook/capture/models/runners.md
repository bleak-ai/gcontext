# The model runners

A model runner answers the Claude calls of gcontext. `GCONTEXT_MODEL_PROVIDER` picks one:

- `claude` (default): runs `claude -p` with your Claude Code login. It removes `ANTHROPIC_API_KEY` from the environment of the call, so an API key alone does not work with it. `--safe-mode` keeps out your CLAUDE.md, hooks, skills, and MCP servers.
- `replay`: the recorded answers of a folder, with no call. `GCONTEXT_RECORD` saves answers in the form it reads.
- `anthropic`, `openrouter`: the API of Anthropic or OpenRouter with a key. For calls with no tools. Built and not used.
- `stub`: fixed answers for tests.

gcontext cannot ask the agent of a session for a model call through MCP: Claude Code does not support MCP sampling, and the protocol deprecates it (not checked again). So an agent can only give answers through tools that gcontext offers (the idea in [the table of modes](../modes/table.md), not built).
