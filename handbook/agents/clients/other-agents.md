# Connect Codex or pi, agents with no reader

Codex saves its sessions in `~/.codex/sessions/`, and pi in `~/.pi/agent/sessions/`. gcontext has no reader for them. `codex exec` as a model runner is an idea, not built. Until gcontext has a reader:

- `gcontext init` writes a block into `AGENTS.md`, if the project has an `AGENTS.md`. The block lets Codex and pi read the handbook. There is no guard: the block only says how to read.
- Codex is not connected until the user approves the two gcontext session entries in `/hooks` in Codex. After the approval, the user sends the setup sentence again in the repo.
- Send their sessions as text ([contract/send/text.md](../contract/send/text.md)) or as packages ([contract/package/](../contract/package/index.md)).

For Claude Code, `gcontext init` writes no block into `CLAUDE.md`. The maintainer: "I am not a fan of gcontext adding this load block in claude.md". Hooks replaced it. A package handbook still gets the block in both files.
