# The steps of a client

A client whose agent a person sets up by hand, for example a Claude Code plugin, lists the steps in `steps`. The person does them where the agent runs, not on the page. The Agents tab draws them as numbered steps in Add agent, on the card of a client with no agent yet, and in How it was set up on the card of an agent, with a Copy button for each command. When a step has the blank `<agent>`, a name field above the steps fills it. That field sends nothing and registers nothing: the agent registers itself. An empty field fills `<agent>` with the name that the field shows in grey. The `command` of the client shows under the steps, after the line `commandNote` of the client file, else "Other way, with gcontext installed on this machine:". A command with the blank `<agent>` gets a name field above it, which fills the blank. No step shows as done before a Connect. A folder of the waiting list that asked before the page opened shows under one folded line with a quiet Connect: the list is for the whole server, so it can be another project.

| Field | Value |
| --- | --- |
| `title` | The step, in a few words. |
| `command` | Optional. A text to copy, with the blanks `<server>`, `<name>`, `<agent>`, and `<public>`. A new line is a new line of the text. `<public>` is `GCONTEXT_PUBLIC_ADDRESS` of the server; with no such value, the page shows a line that says the server has no public address, not the command. |
| `note` | Optional. One sentence under the step. A part in backticks shows as code. |
| `list` | Optional. A `GET` address under the prefix of the client, with no blank: the waiting list. See [The waiting list of a step](waiting-list.md). |
| `ignore` | Optional, with `list` only. A `POST` address under the prefix of the client, with no blank. |

`steps` and `actions` are two fields: the steps are what a person does where the agent runs, and the actions are what the page does. The loader checks both, and a client file with a step that does not fit is left out with its reason.
