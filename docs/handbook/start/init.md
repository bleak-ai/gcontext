# Start a handbook with gcontext init

Run these commands in the project folder. They make no model call.

```
gcontext doctor              check Node, uv, claude, the data folder, and each handbook
gcontext init                set up the handbook of this project
gcontext build <name>        make the first fact index (no model call)
gcontext viewer              open the local viewer
```

`init` writes `settings.json` and `rules.md` in the state folder, the starter handbook, the Claude Code hooks, and the block in `AGENTS.md`. The name is the name of the folder, and the handbook is `<project>/handbook/`. A second `init` keeps the handbook of `settings.json`.

| Option | Effect |
| --- | --- |
| `<name>` | Another name. |
| `--project <dir>` | Another project folder. |
| `--handbook <dir>` | Another handbook folder. |
| `--reader claude-code` or `package` | Where the sessions come from: see [capture/sessions/](../../capture/sessions/index.md). |
| `--rules <file>` | Copy this file as `rules.md`, in place of the starter rules. |
| `--since <date>` | The start time, in place of now. |
| `--no-load` | Do not add the hooks. |

A new handbook from `init` has a blank `{{...}}` in its root `index.md`. The agent offers to fill the handbook with the seed skill: see [guides/new-handbook.md](../guides/new-handbook.md).

The starter rules are [templates/rules.md](../../../templates/rules.md). Every later handbook gets them, so a change there does not reach a handbook that exists.
