# Start a local handbook

On macOS, Linux or Windows with Node 22.13 or later, uv, and a signed-in Claude Code or Codex CLI, open the project in your agent. Follow the [README installation steps](../../../README.md#set-up), then paste the handbook setup request:

```text
Set up gcontext in this repo using https://gcontext.ai/setup
```

The agent runs `gcontext setup` in the project and shows what it will read and write. Reply **yes** to connect the helper. Setup tests the connection with a short model call. The agent uses your existing docs to build `handbook/` and checks the result. If the repo already has a gcontext handbook, setup connects this computer to it and keeps its pages.

A new handbook starts from a preset: a named set of folders, each with one line on what goes there. The only preset now is code repo: product, architecture, connections, plans. Its file is [templates/presets/code-repo/index.md](../../../templates/presets/code-repo/index.md). Setup writes the root `index.md` from it and names the preset in step 1. A folder is made only with its first page. Until then its line in the root `index.md` has no link and the mark `(no pages yet)`. After setup, the capture makes the folder, its `index.md`, and the link the same way. A person cannot choose another preset yet.

Start reading at `handbook/index.md`. Include a new handbook in your next commit. After each finished session, the helper adds what matters to the handbook. To see what a session added, type `/gcontext` in Claude Code or `$gcontext` in Codex.

## Older handbooks created with init

Earlier versions used `gcontext init`. For those handbooks, the [starter rules](../../../templates/rules.md) supplied the initial rules. A blank in the root guide let the agent offer to [fill the handbook with the seed skill](../guides/new-handbook.md). The reader setting chose the [source of session records](../../capture/sessions/index.md).
