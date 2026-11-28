# The tools of the door

| Tool | For | What it does |
| --- | --- | --- |
| `list` | each agent that reads | A folder: its guide `index.md` first, then its folders and files. |
| `read` | each agent that reads | A file, from `offset` for `limit` lines, up to 2000. The first line of the answer names the file and the lines. |
| `search` | each agent that reads | The lines that hold all the words, as `path:line: text`. Plain text search. |
| `report` | an agent that sends, of a client that declares `doorSend`, in a handbook with no `evidence` | The text send as a tool: [contract/send/report.md](../contract/send/report.md). |
| `write`, `edit`, `move`, `remove` | always listed; they work with Change files directly on | [Direct changes](direct-changes/index.md). |

The door refuses a path with `..`, an absolute path, a hidden file, a link that leads out of the handbook, and the `exclude` paths of `settings.json`. `protect` of `settings.json` holds line patterns that no change may touch.
