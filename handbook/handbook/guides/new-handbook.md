# The guides of a new handbook

The guides of a handbook made by `gcontext init` come from [templates/handbook/](../../../templates/handbook/). A handbook made by `gcontext setup` starts from a preset: see [start/init.md](../start/init.md). The root `index.md` starts with the blank `{{one sentence: what the project is}}`, and each guide lists `(none yet)`. While the root `index.md` holds a `{{...}}` blank, the handbook is new:

- The start text of the Claude Code hooks and the `AGENTS.md` block have a setup line. The agent offers to set up the handbook with the seed skill ([skills/gcontext-seed/SKILL.md](../../../skills/gcontext-seed/SKILL.md)).
- The guard lets writes into the handbook through.

The seed skill reads a project with code, or asks the user about a new project. It writes the first files, fills the file lists, and fills the blank of the root `index.md` as its last write. After that write, the start text has no setup line, and the guard asks before each write into the handbook. The seed also removes the setup line from the `AGENTS.md` block. If you fill the blank by hand, run `gcontext init` again in the project: it writes the block without the setup line.

A handbook of Start a handbook has no such starter: see [start/](../start/index.md).

Code: `templates/handbook/`, `src/cli/init.ts`, `src/gateway/state/handbook.ts`.
