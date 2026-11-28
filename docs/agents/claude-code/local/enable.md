# Turn on the load of a local handbook

```text
gcontext load myproject --on --preview
gcontext load myproject --on
gcontext load myproject --check
```

Replace `myproject` with the handbook name from `gcontext list`. You can run the command from any folder: it uses the configured project of the handbook. Start a new Claude Code conversation in that project. Existing conversations may keep their old hook settings.

`--on` also updates the hooks of a project that an earlier version set up: it adds the guard, and it keeps one copy of each hook. If `CLAUDE.md` still has the load block of an earlier init, `--on` and `--check` print one line: the hooks replace it, so you can delete the block. gcontext does not remove it.

`gcontext init` in the project folder installs the hooks for a new handbook. In the first conversation, the agent offers to set up the handbook. A second init keeps the hooks as they are. After `--off`, a second init keeps them off.
