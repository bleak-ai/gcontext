# gcontext connect

`gcontext connect` is the second way to connect Claude Code to a handbook on a server. The main way is [the plugin](plugin/index.md).

On a machine with gcontext installed, in the project folder:

```text
gcontext load myproject --off
gcontext connect https://example-host.TAILNET.ts.net myproject
```

Run `--off` first only if the local hooks of the same handbook are on in this project. `connect` refuses while they are on. It also stops before it registers the agent when the `claude` command is not on PATH.

```text
Connected myproject to example-host.TAILNET.ts.net. No model call.

  agent   macbook (claude-code)
  load    index-at-start
  add     whole-session
  hooks   curl calls in .claude/settings.local.json
  door    MCP server gcontext, local to this project

The prior status line is saved, and its lines show above the handbook reads.
Off: gcontext load myproject --off
Next: open Claude Code in this folder.
```

1. It asks the server to make the agent file of this machine. The server must have the handbook.
2. It runs `claude mcp add --scope local --transport http gcontext <server>/mcp/<name>/<agent>`: the door with the agent in its address.
3. It writes the hooks into `.claude/settings.local.json`, with the same merge as `gcontext load --on`. Your other hooks and settings stay. The prior status line is saved for `--off`.

Options: `--agent <id>` (the default is the first part of the host name), `--label <text>`, and `--project <dir>` (the default is the current folder). A second `connect` with nothing to change writes nothing. After you change your user status command, run `connect` again.

Off: `gcontext load <name> --off`. It removes the hooks and the status line of `connect`, puts the prior status line back if `connect` still owns it, runs `claude mcp remove --scope local gcontext`, and takes the lines of the handbook copy out of the exclude file. The folder `gcontext-handbook/` and the agent file on the server stay.

There is no guard: no handbook file is on this machine.
