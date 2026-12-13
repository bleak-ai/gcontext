# The read display of a local handbook

The read display is the status line of Claude Code in a project with a local handbook. It shows the handbook files that the Read tool returned:

```text
myproject
  This turn
    connections/sentry.md
  Earlier
    connections/index.md
```

- A file appears only after the native Read tool returns its text. A repeated file moves back to This turn and appears only once. Each new prompt moves the files of the last turn to Earlier.
- `(partial)` marks an incomplete read of the latest version of the file. Earlier reads cannot complete a current partial read.
- A turn without a Read keeps the earlier files below `This turn: no reads`. A session with no recorded read shows `<name>: no handbook reads this turn`.
- After a compaction, older reads move to Before compaction. A resume uses Before resume, and other context resets use Before restart. These are records of reads, not a claim that the text is still in the context, or that Claude used it.
- It shows at most ten rows and 100 columns. `+N more files` counts hidden files, and `...` marks cut text. The name has an accent color, current files are bold, and earlier files are dim. `NO_COLOR` or `TERM=dumb` gives plain text.
- It refreshes on Claude Code events and once each second. It can hide while Claude Code shows a menu or a permission prompt.

Not recorded: Bash reads, search results, automatic instruction imports, and reads of child agents. The reader `package` and other agents have no read status.
