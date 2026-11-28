# Configure a project handbook

Open `handbook/rules.md` to choose what future sessions contribute. In **Keep**, describe decisions and instructions worth saving. In **Drop**, describe what to leave out. In **Writing**, describe how to organize and word the new material. Setup uses every source document when organizing the first handbook. The daily rules apply after setup.

`handbook/index.md` introduces the project and links to its folder guides. Open `handbook/references/setup-report.md` to trace a passage back to its source. A memory note that conflicts with a current page appears in `handbook/references/memory-review.md` for a decision.

## Capture

A typical capture uses 2 model calls through the signed-in agent that finished the session. Run `gcontext off` in the project to pause capture. Run `gcontext on` to resume. Use `gcontext doctor` to inspect pending sessions. Run `gcontext setup` to test the helper again.

Open Sessions with `/gcontext` in Claude Code or `$gcontext` in Codex. Run `gcontext log --capture <id>` for the source and reason. Use `gcontext undo --change <id>` for a particular change.

## Move or restore a setup

Run `gcontext reset --project <absolute-project-root> --dry-run` to see what will move. Add `--with-handbook` to include handbook files from the trial. Add `--machine-if-unused` to move the login helper when the last project is removed. Run the same command without `--dry-run` to save a backup. To bring back that setup, run `gcontext restore <restore-manifest>` with the path printed by reset.

Use the [advanced guides](advanced/index.md) for an earlier local setup or server connection.

[Earlier local settings](advanced/local-settings.md) lists the defaults for projects created with `gcontext init`.
