# Settings for a project using gcontext init

You tune gcontext in two files. The next capture reads a change. No restart is needed.

## The rules

`handbook/rules.md` says what a session adds to the handbook.

```markdown
# Rules of the handbook myproject

Purpose: a later session knows what this project is, why it is as it is, and how to work on it.

## Keep

- project-decision: A decision about the product or the system, with its reason.
- how-to: The steps of work that comes again, for example a release or a test run.

## Drop

- one-task: What only one task needed.

## Writing

- A new subject gets its own file.
```

- The text at the top is the purpose. The model reads it with the session.
- Keep and Drop have one line for each kind of information: `- <id>: <one sentence>`. A Drop line wins over a Keep line. Use each ID one time.
- Writing is optional. It says how gcontext writes into the files.
- Three Drop lines are always there, and you cannot remove them: no repeat of the handbook, no secret, and no copy of data that lives in another system.

When gcontext cannot read the file, the capture stops before any model call. `gcontext doctor` names the line and the fix.

Where new information goes is not in the rules. The `index.md` of each folder says it. Change the guide to change the place.

## The settings

`~/.gcontext/<name>/settings.json`. `gcontext list` prints the paths.

| Key | Meaning | In a new handbook |
| --- | --- | --- |
| `review` | `true`: each change waits for your Accept. | not there: gcontext accepts by itself |
| `since` | Sessions before this time are not captured. | the time of `gcontext init` |
| `model` | The Claude model of every call. | `"sonnet"` |
| `exclude` | Files of the handbook that gcontext does not read or change: a file, a folder that ends with `/`, or `*.<ext>`. | `["rules.md"]` |
| `protect` | Regular expressions. A capture cannot change or remove a line that matches one. | `[]` |
| `capture` | How a session becomes a change: `two-calls`, `filter`, `steps`, or `shortlist`. The last three use Jev, an optional decision model with its own key. | not there: `two-calls` |

All keys: [advanced/configuration.md](configuration.md).

## Review each change

Set `"review": true`. The start line then says that a change waits. Open the viewer:

```
gcontext viewer
```

It is a local web page. It shows each session, what the capture kept, what it dropped, and the changes of each file. Accept writes them. Reject changes nothing. `gcontext` with no word opens the same viewer at the handbook of the folder: its files, and each change with Undo. After setup, `/gcontext` in Claude Code and `$gcontext` in Codex open Sessions. The helper opens the viewer when you follow a capture link. `gcontext doctor` prints the page address.

## A session from before the handbook

```
gcontext inbox --before-since
gcontext capture <session> --before-since
```

The list shows the session IDs. Each capture makes about 2 model calls.

## The status line

```
gcontext on --status-line
```

This shows the handbook files that Claude Code reads, in its status line. It is off by default. Your own status line stays above it.

## Another place or name

`gcontext init <name> --handbook <dir>` takes another name and another folder. `GCONTEXT_DATA_DIR` sets another data folder than `~/.gcontext`. Set it in the terminal of Claude Code too, because the hooks read it there.

## The setup conversation

After you say yes, the helper tests the signed-in agents and checks a handbook change and its Undo. Your agent reads the documents and writes the pages. gcontext compares the documents with those pages and turns capture on. If setup stops, follow the action in the message and reply. To continue in another chat, send the setup sentence again.
