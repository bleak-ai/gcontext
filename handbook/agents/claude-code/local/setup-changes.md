# What gcontext load writes on the machine

`gcontext load <name> --on` and `gcontext init` make these changes:

- It writes native hooks, the guard (a `PreToolUse` hook on the file tools), and a status command to `<project>/.claude/settings.local.json`. It keeps unrelated hooks and permissions. It saves its configuration, the prior project settings, and the read records under `~/.gcontext/<name>/load/` (or the data folder of `GCONTEXT_DATA_DIR`).
- The display replaces the project status command. It runs the command it replaced first and shows the reads below that output, so a status line such as a HUD stays. Without a prior project command, it runs the status command of `.claude/settings.json` of the project, or else of your user settings (`~/.claude/settings.json`, or the folder of `CLAUDE_CONFIG_DIR`). `--off` restores the prior command if the display still owns that setting.
- A project has one status command. A second handbook of the same project gets its own start hook and its own guard, and the status command stays with the first handbook. `--check` of the second says `without the status line of the project`.
- The installed commands use absolute paths to Node, gcontext, and the saved configuration. Keep the gcontext folder. If you move it, or change Node, run `gcontext load myproject --on` from the new installation.
