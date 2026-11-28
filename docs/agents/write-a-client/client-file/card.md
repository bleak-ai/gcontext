# The texts of the card in client.json

The card of an agent shows where it works, a Read row, and a Write row. [agents-tab/](../../agents-tab/index.md) says what the card shows. These optional fields of `client.json` give the texts:

| Field | Value |
| --- | --- |
| `where` | One sentence: where the agent works. Blanks: `<label>` (the name of the agent), `<agent>`, `<name>`, and `<project>` (the project folder of a Claude Code agent, with `~` for the home folder). A sentence that keeps a blank does not show. |
| `line` | One line under the name of the kind in Add agent. Without it, the sentences show. |
| `read` | The Read row: `text` (what happens, and who does it), `via` (the way, for example "via the MCP tools list, read, search"), and `call`, the kind of the call that proves the row: `start`, `read`, or `send`. The client must make a call of that kind. Optional `commandVia`: the grey line for an agent that the `command` of the client set up (a register with no client), when its way differs from the steps. No `read`: the row says "Does not read the handbook". |
| `write` | The Write row, with the same three fields. |
| `off` of `read` or `write` | Optional: the texts of the row when the person turns its switch off. `text`: what stops, after "Off: ". `more`: one grey line, what the agent sees then. No `off`: the core line "Off: does not read the handbook" or "Off: does not write to the handbook". The texts may name the client, so they live in the client file, not in the core. |
| `mark` | The icon of the kind: `paths`, one to eight SVG paths in a 24 by 24 box, drawn as lines, and `hue` (optional, 0 to 360), the hue of the lines. No hue: the lines take the color of the text. A path is path data only, so a client file brings no markup. |

`read` and `write` take the blanks `<name>` and `<agent>`. A client file without `read` or `write` gets its rows from its calls: the call of the kind `read`, and the call of the kind `send`, with what the call does and its address. An agent that only sends has no Read row, and an agent that only reads has no Write row. For example the rows of `chat-copy`:

```json
"read": { "text": "You paste the handbook into the chat", "via": "via copy and paste: the button Copy the handbook", "call": "start" },
"write": { "text": "You paste the report of the chat here", "via": "via copy and paste: the box Paste the report on this card", "call": "send" }
```
