# Claude Code with a local handbook

This folder is for a handbook on the same machine as the project. `gcontext init` installs three things in the Claude Code settings of the project. `gcontext load <name> --on` installs the same. None of them makes a model call. For a handbook on a server, see [../index.md](../index.md).

- **The start text.** At the start of each session, on resume, on clear, and after a compaction, a hook gives the agent the root `index.md` of the handbook and three rules of use: read the guide (`index.md`) of a folder before its files; do not write or change files in the handbook; gcontext reads the session when it ends and proposes the changes, and the user accepts or rejects them. While the handbook is new, the start text also asks the agent to offer the setup.
- **The guard.** Before Write, Edit, MultiEdit, or NotebookEdit changes a file inside the handbook folder, Claude Code asks you. It asks and does not block: a direct request goes through with one yes. It compares real paths, so a relative path, `..`, and a symbolic link give the file that the write reaches. While the root `index.md` still holds its `{{...}}` blank, the guard lets the writes of the setup through. The guard does not see the Bash tool.
- **The read status.** It shows the handbook files that the Read tool of Claude Code returned: This turn, Earlier, and reads before a compaction or resume. It supplies no handbook text and selects no file.

A local Claude Code session counts as finished when its SessionEnd hook runs, or when its file stays unchanged for 30 minutes and no live Claude process says it is busy. The first quiet scan counts older sessions but does not read them.

Why the guard and the no-write rule: in the first trial the agent wrote handbook files by itself, and the maintainer wants proposals that a person reviews. Why not a block in `CLAUDE.md`: "I am not a fan of gcontext adding this load block". Why the status shows observed reads only: a hook that picked files from the prompt words showed files that Claude never read. "I want that we show the files that are actually read".

In this folder:

- [enable.md](enable.md): `gcontext load <name> --on`, and what a second run does
- [inspect.md](inspect.md): check, show the reads, and turn off
- [display.md](display.md): what each line of the read display says
- [troubles.md](troubles.md): no reads appear: what to check
- [setup-changes.md](setup-changes.md): the files and settings that it writes, and the status line it replaces
- [older-modes.md](older-modes.md): `--mode tree`, `status`, and `focus`, from older setups
