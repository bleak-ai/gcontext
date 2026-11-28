# Load: how the agent reads the handbook

Load is the part of gcontext that brings the handbook to the agent. There are two ways today:

- **A handbook on a server.** Run `gcontext connect <server> <name>` in the project. It adds the hooks and the MCP door, and the agent reads the handbook through the door. See [server.md](server.md).
- **A handbook on this machine.** `gcontext init` adds the hooks to the project, and `gcontext load <name> --on` adds them again. They give the agent the root `index.md`, guard the handbook, and record which handbook files the agent read. See [read-status.md](read-status.md).

The three older modes below still work with `gcontext load <name> --mode <mode>`: `focus` (the base of `--on`), `status`, and `tree`. This page is their reference.

## Focus: current and earlier handbook reads

This is the behavior reference for the product read status. Use `gcontext load <name> --on` for normal setup. See [Read status](read-status.md) for the user guide. The `--mode focus` command remains compatible with earlier setups.

Focus shows successful native Read results. The agent chooses which files to read. Focus does not select files from prompt words or supply handbook text.

### Enable

Use the command from this checkout. Replace `<name>` with the handbook name.

```text
gcontext load <name> --mode focus --preview
gcontext load <name> --mode focus
```

Start a new Claude Code conversation in the configured project. Existing project instructions tell Claude where the handbook is. Focus adds no text at startup, resume, compaction, or a prompt.

An existing focus status installation uses the new history display on its next refresh. It uses saved reads without a migration or another Read. No setup change is needed for an installation that already has the focus status command.

### Read display

The status puts current reads first. Earlier reads use dim text.

```text
gymsite
  This turn
    connections/sentry.md
  Earlier
    connections/cloudflare.md
    product/index.md
```

A file appears only after the native Read tool returns its text successfully. Each new prompt moves the previous turn's files to Earlier. A file read again moves back to This turn. It appears only once. Current reads keep their first observed order. Earlier reads put the most recent file first.

`(partial)` means that the selected group's records cover only part of the latest file version. Current coverage uses only this turn's reads. Earlier reads cannot complete a current partial read. Old injected records never count as native reads.

A turn without a recorded Read keeps its history:

```text
gymsite
  This turn: no reads
  Earlier
    connections/sentry.md
    connections/cloudflare.md
```

A session with no recorded reads shows one line: `gymsite: no handbook reads this turn`.

After compaction, older reads move to Before compaction. A resume uses Before resume. Other context resets use Before restart. The label names the latest boundary. These are records of reads, not a claim that the text remains in context.

The status refreshes on Claude Code events and once each second. It can hide while Claude Code shows a menu or a permission prompt. It shows at most ten rows and 100 display columns per row. Each nonempty group keeps space for a file and, when needed, an omitted count. `+N more files` counts hidden files in that group. `...` marks clipped text.

The handbook name has an accent color. Current file names use bold text. Earlier files, labels, and counts use dim text. `NO_COLOR` or `TERM=dumb` selects plain text.

### Full history

Show the full folder tree of files read in the session:

```text
gcontext load <name> --show
```

The tree uses the same groups and partial labels. It includes every recorded file. It excludes unread files and automatic loads.

Show exact paths and line ranges:

```text
gcontext load <name> --details
```

`read 1-14` means that Read returned lines 1 through 14. If a file moved to This turn, its earlier ranges appear below that file. The detail report keeps ranges from different file versions and context periods separate. Add `--session <id>` to either command to select one conversation.

The reports describe observed reads. They do not show automatic instruction imports or prove that Claude used a file in an answer.

### Test

1. Ask: `Use Read to read the handbook file connections/cloudflare.md.` The file appears under This turn.
2. Ask: `Use Read to read the handbook file connections/sentry.md.` Sentry appears under This turn. Cloudflare moves to Earlier.
3. Send: `Say OK. Do not call tools.` Both files appear under Earlier.
4. Ask Claude to read Cloudflare again. It moves to This turn and appears only once.
5. Optionally compact the conversation. The older files move to Before compaction.
6. Run `gcontext load <name> --show` to inspect the full folder tree.

Use files that exist in your handbook. A failed Read adds no file. A prompt that mentions a file does not create a read record.

Disable focus with `gcontext load <name> --off`. The installer restores the prior project status command unless it was changed after setup. Start a new conversation after a mode switch or disable.

### Scope and proof

Focus observes the native Read tool in the current session. It does not record Bash reads, search results, automatic instruction imports, or child-agent reads. The filename must resolve to a Markdown file inside the handbook. Failed and unsupported results add no read evidence.

The reader accepts the reported final empty line and Windows newlines. A malformed line count is rejected. Existing saved automatic loads stay in the saved records but never appear in focus history.

Run `npm run check` and `npm run e2e:load`. The proofs use real CLI and hook processes with temporary projects and state. They make no model calls.

- [Focus proof](../../tests/e2e/artifacts/load-focus.md): the Sentry prompt, observed reads, old automatic loads, and failed results.
- [Turn proof](../../tests/e2e/artifacts/load-turns.md): turn changes, repeated reads, late results, parallel reads, and session isolation.
- [Display proof](../../tests/e2e/artifacts/load-display.md): the Cloudflare Read format, partial labels, color, and output limits.
- [History proof](../../tests/e2e/artifacts/load-history.md): earlier reads, compaction, repeated files, row allocation, and the full reports.

Live Claude Code rendering and browser checks were not run.

## Status: the handbook tree in the status line

This mode serves the vision requirement: "gcontext is very easy to use and to understand."

### Failure cases, before code

- Startup can send too much text. Send only a bounded part of the root `index.md`.
- A failed read can look like a successful read. Use only the successful native Read records from the shared load code.
- A successful Read can be hidden by an earlier injection. Keep the native Read evidence distinct from the sent text.
- A partial read can look complete. Combine line ranges only for the same file version.
- Old records can look current after compaction. Mark them as `earlier`.
- File names can contain terminal controls. Replace unsafe display characters.
- A large handbook can fill the terminal. Limit the row count and width. Show when rows or text are cut.
- Unread folders can disappear from the view. Include them when room remains.
- A status refresh can send the index again. Select text only on a session start.
- Read events can produce repeated messages. Write read changes only to the native status line.
- A status line can imply that the model used or remembers a file. Report load and read records only.
- A project can already have a status line. The shared installer must save it and restore it when this mode stops.

### Use

Enable this mode for a configured handbook:

```text
gcontext load <name> --mode status
```

Start a new Claude Code conversation in its project. The session hook sends a bounded root `index.md` excerpt. The native status line shows a small handbook tree. Claude Code refreshes the status line when its own events occur.

The status line reports evidence:

- `sent`: the hook sent the full file for the current context period.
- `read`: native Read results cover the full file for the current context period.
- `partial`: only part of the file has a current load or read record.
- `earlier`: the file has a record from before compaction.
- `unread`: no load or read record exists for this session.
- `unknown`: no record exists and a context reset makes the current context uncertain.

These records do not prove that the model used a file. They do not prove that its contents remain in context.

The tree uses at most 12 rows. Each row uses at most 100 display columns. A smaller terminal width reduces this limit. `...` marks cut text. A final row reports hidden tree rows. Current reads come before older and unread branches.

### Test in a new conversation

1. Run `gcontext load <name> --mode status`.
2. Start a new Claude Code conversation in the configured project.
3. Check that the status line shows the handbook name and the root index state.
4. Ask Claude Code to read one short handbook file with its native Read tool.
5. Check that the file state changes to `read`.
6. Ask it to read a small line range from a different, longer file.
7. Check that this file state shows `partial`.
8. Run `/compact`.
9. Check that old read records show `earlier`. A new index injection can show `sent` or `partial`.
10. Run `gcontext load <name> --show --session <session-id>` to inspect the saved evidence.
11. Run `gcontext load <name> --off` to restore the prior project status line.

Run the automated proof with `node --import tsx tests/e2e/load-status.ts`. It uses native event input in a temporary project. It saves [the proof artifact](../../tests/e2e/artifacts/load-status.md). It makes no model calls. Live Claude Code rendering needs the manual check above. Browser checks are not run.

## Tree: the handbook tree as a hook message

This serves the vision line: "what the agent loaded" can help place a contribution.
It also serves the line: "gcontext is very easy to use and to understand."
Tree mode shows the handbook files and the available load evidence.

### Failure cases

These cases were written before the implementation.

- An ordinary prompt loads the same index again. Load the root index only at session start.
- A large index consumes too much space. Limit its excerpt by lines and characters.
- A Read result covers only part of a file. Show `partial`, not `full`.
- Two excerpts have a gap. Keep `partial` until the recorded ranges cover the file.
- A file changes between reads. Do not merge ranges from different file versions.
- Compaction removes reliable evidence about current content. Show `earlier` for prior evidence.
- A new start after compaction fails to load the index. Load the index for that start.
- A filename adds a terminal escape or a false line. Escape control characters in display names.
- A large handbook fills the terminal. Limit the tree and state the number of omitted files.
- A deep folder makes a wide display. Limit indentation and show its full relative path when needed.
- A failed or duplicate Read changes no evidence. Do not show a new message.
- A tree suggests that the model used a file. State that labels describe evidence only.
- A new session shows evidence from another session. Keep each session separate in the shared record.
- The root index does not exist. Show the inventory with no injection.

### Behavior

Enable this mode from the project folder:

```text
gcontext load <name> --mode tree
```

The handbook must have a root `index.md` when you enable the mode.
Use `--preview` with the mode command to inspect the setup without a write.
Start a new Claude Code conversation after you enable or switch a mode.

The reader installs native Claude Code hooks. It uses no MCP server.
At session start, it supplies a bounded excerpt of the root `index.md`.
The excerpt has at most 120 lines and 12,000 characters.
An ordinary prompt supplies no new excerpt.
Existing `CLAUDE.md` imports stay active.
The report does not track those imports.

The hook returns a text tree in `systemMessage`.
It returns the tree at session start, after a changed successful Read, and at compaction.
The command below also shows the saved tree:

```text
gcontext load <name> --show --session <session-id>
```

Example:

```text
gcontext: tides
+- index.md [full]
`- product/
   +- index.md [unread]
   `- overview.md [partial]
Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.
```

`full` means that recorded ranges cover all lines of one file version in the current period.
`partial` means that current evidence covers some lines.
`earlier` means that the record has evidence only from before compaction or a resumed start.
`unread` means that the record has no evidence for that file.
These labels do not prove that Claude used the content or still retains it.

The tree shows at most 80 files and 160 rows.
It states the number of omitted files.
The order is stable.
Names with control characters use visible escapes.
After compaction, the next session start supplies the root index again.

### Proof

The E2E proof uses native hook event input and the installed command.
It uses a temporary project, handbook, and data folder.
It makes no model call.
It writes its result to `tests/e2e/artifacts/load-tree.md`.
The proof does not test live Claude Code rendering.

Run it from this repository:

```text
node --import tsx tests/e2e/load-tree.ts
```

### Check in a new Claude Code conversation

1. Enable tree mode for the handbook.
2. Start a new Claude Code conversation in its project.
3. Check that the start message shows the tree.
4. Ask Claude to use Read for one handbook file.
5. Check that this file changes from `unread` to `full` or `partial`.
6. Send an ordinary prompt. Check that it adds no repeated tree.
7. Run `/compact`. Check that old read evidence becomes `earlier`.
8. Check that the new start supplies the root index again.
9. Compare the display with `gcontext load <name> --show --session <session-id>`.

The actual display depends on the Claude Code hook UI.
The saved report stays available through `--show`.

Disable the mode with `gcontext load <name> --off`.
Start a new conversation after this command.
Saved load records remain available.
