# Limits of agents and models

- **Claude Code is the only agent with its own reader.** The reader `claude-code` reads the records of Claude Code. Any other agent sends text, or writes session packages (the reader `package`). Readers for Codex and pi are planned, not built. See [clients](../../agents/clients/index.md).
- **A Claude Code login.** The default model runner calls `claude -p` on your login. It removes `ANTHROPIC_API_KEY` from the call, so a key alone does not work with it. Two other runners exist, `anthropic` and `openrouter`, with their own keys ([models](../../capture/models/index.md)).
- **Platforms.** Tested on macOS, with a server on Linux. On Windows the check and the score work. Turning sessions into handbook changes still uses Mac/Linux-only code in the Claude model runner, and `gcontext show` cannot find the session there. Codex hooks and a real Windows machine are untested.
