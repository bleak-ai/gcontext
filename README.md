# gcontext

gcontext gives your coding agent a handbook of project decisions, architecture, services and plans. Claude Code or Codex organizes the first handbook with you in the chat where you ask for setup.

## Requirements

Use macOS, Node 22 or later, [uv](https://docs.astral.sh/uv/), and a signed-in [Claude Code](https://claude.com/claude-code) or Codex CLI. Local text comparison uses a small embedding model that uv downloads on first use.

## Install and set up

For the public release, install the package:

```
npm install -g @bleak-ai/gcontext
```

For a local trial, keep the supplied guide and tarball together. Install the tarball and open your coding agent in the project. Replace the example path with the absolute path to the supplied guide when you paste this line.

```text
Set up gcontext in this repo using /path/to/release/gcontext-setup.md
```

Reply **yes**. The helper tests the signed-in agents and checks that it can write a page and undo the change. Your agent then reads the project documents and memory notes and writes the handbook. The setup report lists where each document went and which sentences need a closer look.

## Every day

Start a session in the registered project or a subfolder. The agent follows the handbook and can write a plan or decision when you ask. When the session ends, its own signed-in agent captures what `handbook/rules.md` asks it to keep. A typical capture uses 2 model calls. The next session shows what changed.

Use `/gcontext` in Claude Code or `$gcontext` in Codex to open Sessions. Select a session to see its source and proposal. Each capture in the session start list links to its own page. In a terminal, `gcontext log` shows the history and `gcontext undo` takes back the latest change. An edit to the same file can prevent Undo.

Use `gcontext off` to pause capture for this project and `gcontext on` to resume. Run `gcontext setup` to continue setup or test this Mac again.

## More

- [How it works](manual/how-it-works.md) follows a session from start to capture.
- [Configuration](manual/configuration.md) explains the handbook rules and settings.
- [Limits](manual/limits.md) describes supported hosts and recovery.
- [Advanced guides](manual/advanced/index.md) cover earlier local setups and server connections.

[License](LICENSE)
