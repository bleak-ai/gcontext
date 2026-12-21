# Start a local handbook

On macOS, Linux or Windows with Node 22.13 or later, uv, and a signed-in Claude Code or Codex CLI, open the project in your agent. Follow the [README installation steps](../../../README.md#start), then paste the handbook setup request:

```text
Set up gcontext in this repo using https://gcontext.ai/setup
```

The agent runs `gcontext setup` in the project and shows what it will read and write. Reply **yes** to connect the helper. Setup tests the connection with a short model call. The agent uses your existing docs to build `handbook/` and checks the result. If the repo already has a gcontext handbook, setup connects this computer to it and keeps its pages.

Setup writes only in `handbook/` unless the root `CLAUDE.md` and `AGENTS.md` are the same file through a direct link between them. In that case it keeps the link and writes one load block into the real file. The block uses the `@handbook/index.md` import that Claude Code reads. A link to any other file, an indirect link, a linked parent folder, and a hard link are refused. `gcontext reset` removes the block and keeps the link.

A new handbook starts from a preset: a named set of folders, each with one line on what goes there. The only preset now is code repo: product, architecture, connections, plans. Its file is [templates/presets/code-repo/index.md](../../../templates/presets/code-repo/index.md). Setup writes the root `index.md` from it and names the preset in step 1. A folder is made only with its first page. Until then its line in the root `index.md` has no link and the mark `(no pages yet)`. After setup, the capture makes the folder, its `index.md`, and the link the same way. A person cannot choose another preset yet.

The setup check fails when a folder exists while its root line still says `(no pages yet)`, and tells the agent to fix the line. The setup brief tells the agent to make a folder only with its first page, and to add its own folder when knowledge fits none of the preset folders. After setup no code enforces this: capture follows it by model judgment, reading the root `index.md` each session.

No background service runs on any system, macOS included. The session-end hook starts the worker itself. The worker checks every waiting session and stops after 10 minutes with nothing to do. A lock file stops two workers from running at once. This is the same on macOS, Linux and Windows. After a reboot, a waiting check runs at the next session, not at login.
An install of 0.3.0 moves off launchd at its first session after the package update, with no new setup. The old launchd job is stopped and its file is moved aside, not deleted.

A new preset is one more file under `templates/presets/`, with no code change.

Start reading at `handbook/index.md`. Include a new handbook in your next commit. After each finished session, the helper adds what matters to the handbook. To see what a session added, type `/gcontext` in Claude Code or `$gcontext` in Codex.

## Older handbooks created with init

Earlier versions used `gcontext init`. For those handbooks, the [starter rules](../../../templates/rules.md) supplied the initial rules. A blank in the root guide let the agent offer to [fill the handbook with the seed skill](../guides/new-handbook.md). The reader setting chose the [source of session records](../../capture/sessions/index.md).
