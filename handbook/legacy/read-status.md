# The Claude Code hooks: start text, guard, and read status

`gcontext init` installs three things in the Claude Code settings of the project. `gcontext load <name> --on` installs the same. None of them makes a model call.

- **The start text.** At the start of each session, on resume, on clear, and after a compaction, a hook gives the agent the root `index.md` of the handbook and the rules of use: read the guide (`index.md`) of a folder before its files; do not write or change files in the handbook; gcontext reads the session when it ends. The text says if the change is accepted by itself or waits for Accept. With the key `rules` or `review` in `settings.json`, it also names the rules file, and it says that a save ask is said back in the chat, so the capture takes it. The command `gcontext remember` stays for a person who types it. While the handbook is new, the start text also asks the agent to offer the setup.
- **The guard.** Before Write, Edit, MultiEdit, or NotebookEdit changes a file inside the handbook folder, Claude Code asks you. The reason says that the handbook changes through gcontext proposals after the session. Say yes if you asked for the edit. The guard compares real paths, so a relative path, `..`, and a symbolic link give the file that the write reaches. While the root `index.md` still holds its `{{...}}` blank, the guard lets the writes of the setup through. The guard does not see the Bash tool.
- **The read status.** It shows handbook files returned by Claude Code's Read tool: with `gcontext load --show`, and in the status line with `--status-line`. It separates This turn, Earlier, and reads before compaction or resume. It supplies no handbook text.

## Enable for an existing handbook

`gcontext` must be on the PATH. See the [setup steps](../../README.md#set-up).

```text
gcontext load myproject --on --preview
gcontext load myproject --on
gcontext load myproject --check
```

Replace `myproject` with the handbook name from `gcontext list`. The command uses that handbook's configured project. You can run it from any folder.

Start a new Claude Code conversation in that project. Existing conversations may keep their old hook settings.

`--on` also updates the hooks of a project that an earlier version set up. It adds the guard, and it keeps one copy of each hook. If `CLAUDE.md` still has the load block of an earlier init, `--on` and `--check` print one line: the hooks replace it, so you can delete the block. gcontext does not remove it.

```text
cd ~/code/myproject
claude
```

Ask Claude to read a handbook file with its Read tool. For example:

```text
Use Read to read the handbook file connections/index.md.
```

The file appears after a successful Read. Ask for a different file in the next turn. The first file moves to Earlier.

```text
myproject
  This turn
    connections/sentry.md
  Earlier
    connections/index.md
```

A repeated file moves back to This turn and appears only once. `(partial)` marks an incomplete read. Long lists show an omitted count. A turn without a Read keeps the earlier files below `This turn: no reads`.

## Set up a new handbook

```text
cd ~/code/myproject
gcontext init
```

Init installs the hooks. They start in the next Claude Code conversation. In a new handbook, that conversation first offers to set up the handbook. A second init keeps the hooks as they are. After `--off`, a second init keeps them off.

## Inspect or disable

| Command | Result |
| --- | --- |
| `gcontext load myproject --check` | Check the saved paths, project hooks, the guard, and the status command. The guard is ok, missing, or changed. |
| `gcontext doctor` | Include the same check with the other handbook checks. |
| `gcontext load myproject --show` | Show the full folder tree of recorded reads. |
| `gcontext load myproject --details` | Show current and earlier line ranges. |
| `gcontext load myproject --off` | Remove the start hook, the read hooks, the guard, and the display. Keep your own hooks and settings, and the saved read history. |

Add `--session <id>` to `--show` or `--details` when several conversations are active. `read 1-14` means lines 1 through 14. Earlier ranges for a repeated file remain available in the detail report.

## What setup changes

Setup writes native hooks, the guard (a `PreToolUse` hook on the file tools), and with `--status-line` a status command to `<project>/.claude/settings.local.json`. It keeps unrelated hooks and permissions. It saves its configuration, prior project settings, and read records under `~/.gcontext/<name>/load/`, or the data folder selected by `GCONTEXT_DATA_DIR`.

The display in the status line is off by default. `--status-line` installs it (`gcontext init --status-line`, `gcontext load myproject --on --status-line`, or `gcontext on --status-line`). A project that shows it keeps it at a second init or `--on`. The display replaces the project status command while enabled. It runs the command it replaced first and shows the reads below that output, so a status line such as a HUD stays. Without a prior project command, it runs the status command of `.claude/settings.json` of the project, or else of your user settings (`~/.claude/settings.json`, or the folder of `CLAUDE_CONFIG_DIR`). Disable restores the prior command if the display still owns that setting. A status command you change after setup stays in place. A project has one status command. When a second handbook of the same project is set up, it gets its own start hook and its own guard, and the status command stays with the first handbook. `--check` of the second says `without the status line of the project`.

The installed commands are `gcontext hook <event> <name> || true`. The start hook ends with a line that says that gcontext does not run in this session, so a missing, older, or other `gcontext` never blocks a prompt or a tool call. They hold no path: Claude Code finds `gcontext` on the PATH, so an update of Node or of gcontext keeps the hooks. If you set `GCONTEXT_DATA_DIR`, set it in the Claude terminal too. `gcontext init` and `--on` stop when `gcontext` is not on the PATH.

The commands of an earlier version hold the absolute paths of Node and of gcontext. They work as long as these paths exist. `gcontext load myproject --on` replaces them. Start a new Claude Code conversation afterward.

Existing `--mode focus` setups already use this display. They do not need a state migration. The old mode commands remain available for earlier trials.

## If no reads appear

Run `gcontext load myproject --check`. It reports a missing hook, a missing or changed guard, disabled project hooks, a changed status command, or an installation path that needs repair. Run `--on` again to repair the installation after fixing the reported setting.

The check reads project settings. It does not test Claude Code's active trust, managed settings, or user-level hook controls. If the check passes, use `/hooks` in Claude Code to check that hooks can run. Start a new conversation in the configured project. Confirm that the agent used Read on a Markdown file inside the configured handbook.

The status can hide while Claude Code shows a menu or permission prompt. Use `--show` to check saved reads separately from the live display.

## Scope

This version supports the Claude Code reader. The package reader and other agents do not have a read status integration yet. It records native Read results in the current session. It does not record Bash reads, search results, automatic instruction imports, or child-agent reads.

Earlier reads prove that the tool returned text. They do not prove that Claude retained all of it or used it in an answer. Reads before the latest context boundary use Before compaction, Before resume, or Before restart.

The [setup proof](../../tests/e2e/artifacts/read-status-setup.md) runs the real CLI and installed hook commands from a temporary project. The [guard proof](../../tests/e2e/artifacts/load-guard.md) checks the start text in each mode, the guard paths, the setup exception, `--on`, `--off`, `--check`, and two handbooks in one project. The [history proof](../../tests/e2e/artifacts/load-history.md) checks current and earlier reads. No live model or browser check ran in these proofs.
