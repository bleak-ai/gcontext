# The write tools of the door

They change files only for an agent with the switch [Change files directly](index.md).

| Tool | Arguments | What it does |
| --- | --- | --- |
| `write` | `path`, `text` | Writes the whole text of a file. A new path makes the file and its folders. |
| `edit` | `path`, `old`, `new` | Replaces the exact text `old` with `new`. `old` must be in the file one time. |
| `move` | `from`, `to` | Moves a file or a folder to a path that does not exist yet. |
| `remove` | `path` | Removes a file, or a folder with all its files. |

- With the switch off, each tool refuses with one line: turn it on in the viewer. The tools stay in the list, because Claude Code and claude.ai keep the tool list until a reconnect.
- A folder with no file after a move or a remove goes too.
- The write tools have the limits of the read tools. They refuse a change that changes or removes a line that `protect` names, and a folder that holds a hidden, excluded, or linked entry.
