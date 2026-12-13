# What a template or a file of one handbook reaches

Scope: **t** is a template (only new handbooks), **h** one handbook.

| Text | Scope | A change reaches |
| --- | --- | --- |
| `templates/rules.md`, `templates/handbook/` | t | The next `init` in a project ([start](../../../handbook/start/index.md)) |
| `templates/rules-project.md` | t | The short default rules that `gcontext init` writes into `handbook/rules.md` of a new handbook |
| `templates/presets/<preset>/index.md` | t | The root `index.md` of the next handbook that `gcontext setup` makes, and the folder list in its step 1 message and its brief. A handbook that exists does not change |
| `templates/root-index.md` | t | The next handbook of Start a handbook in the viewer |
| `templates/rules-empty.md` | t | Nothing reads it now. It is a dead file |
| `<state folder>/rules.md`, `settings.json` | h | This handbook, at its next capture |
| The handbook files and their `index.md` guides | h | This handbook. A guide decides where information goes |
| `.claude/settings.local.json` of a project | h | This project, at `connect`, `load --on`, or `--off` |
| `<state folder>/agents/<agent>.json` on a server | h | This agent, at its next hook |
| The Claude Code memory of a project | Not gcontext | This handbook has no part in it. It can tell the agent to save facts itself |
