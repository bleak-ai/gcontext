# Remove gcontext from a project

These steps are for a handbook of `gcontext init` on one machine.

- For a Claude Code handbook, run `gcontext load <name> --off` first. It removes the start hook, the read hooks, and the guard, and restores the earlier status command when it still owns that setting. See [agents/claude-code/local/](../../agents/claude-code/local/index.md).
- Delete the block between `<!-- gcontext:begin -->` and `<!-- gcontext:end -->` in `AGENTS.md`, and in `CLAUDE.md` if an earlier init wrote one.
- Delete the state folder `~/.gcontext/<name>/`. The handbook folder is yours. gcontext does not delete it.

To remove a handbook from a server, see [server/handbooks/remove.md](../../server/handbooks/remove.md).
