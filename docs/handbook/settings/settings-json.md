# settings.json of a handbook

`settings.json` is in the state folder of a handbook, `~/.gcontext/<name>/`.

```json
{
  "handbook": "/Users/me/code/myproject/handbook",
  "reader": { "name": "claude-code", "project": "/Users/me/code/myproject" },
  "since": "2026-10-31T10:00:00.000Z",
  "model": "sonnet",
  "grouped": true,
  "exclude": [],
  "protect": []
}
```

| Key | Meaning | Default |
| --- | --- | --- |
| `handbook` | The absolute path of the handbook folder. | `<project>/handbook`, or `--handbook` of init |
| `reader` | `{ "name": "claude-code", "project": <project folder> }`, or `{ "name": "package", "location": <inbox folder> }`. With no location, a package is read from `<state folder>/inbox`. See [capture/sessions/](../../capture/sessions/index.md). | `claude-code` |
| `since` | Claude Code: capture messages at or after this time. Older messages only supply context. Packages: hide sessions that start before it. | The time of init |
| `model` | The model of every Claude call of this handbook: Preanalyse, extraction, proposal, and the Claude build of the fact index. | `sonnet` |
| `capture` | The way a session is captured: `"two-calls"`, `"shortlist"`, `"steps"`, or `"filter"`. See [capture/modes/](../../capture/modes/index.md). | `"two-calls"` |
| `grouped` | `true`: one proposal call sees a group of pieces, so it can write one organized file. `false`: one call for each piece. Acts on the two-call proposal. | `true` |
| `factIndex` | `"code"` or `"claude"`: see [fact-index/](../fact-index/index.md). | `"code"` |
| `exclude` | Handbook paths that gcontext does not read or change: a file, a folder that ends with `/`, or `*.<ext>`. | `[]` |
| `protect` | Regular expressions. A proposal cannot change or remove a line that matches one. It can only add next to it. | `[]` |
| `evidence` | Advanced, not written by init. For a Keep line ID, or `"*"`, the kinds of session part that a piece needs a quote from (`user`, `agent`, `tool`). For example, `{"product-decision": ["user"]}` refuses a decision that only the agent said. | Not set |
| `effort` | Advanced. The effort level of the proposal calls, or `false` for the default of the model. | Not set |
| `clients` | The clients picked when the handbook was made. The Agents tab shows each as waiting until an agent registers. | Not set |
| `start` | `"empty"`: the handbook was made by Start a handbook. gcontext writes it. | Not set |

A wrong value stops the command with the name of the field. `handbook`, `reader.project`, and `reader.location` must be absolute paths. An old `gapMinutes` key is refused, except its old fixed value.

To switch a handbook back from a Jev mode, set `"capture": "two-calls"`.
