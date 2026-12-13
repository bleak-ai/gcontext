# What a user of gcontext needs

On the machine that runs the captures:

- Node 22 or later.
- [uv](https://docs.astral.sh/uv/). The fact index runs a small local embedding model (`BAAI/bge-small-en-v1.5`). The first build downloads it.
- [Claude Code](https://claude.com/claude-code) with a login. gcontext makes its Claude calls with `claude -p`, on that login.
- A key for Jev only for the capture modes that use it ([modes](../../capture/modes/index.md)). The default mode needs no key.

To set up a handbook, read [start](../../handbook/start/index.md).
