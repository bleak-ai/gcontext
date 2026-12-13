# The form of client.json

`clients/<id>/client.json` describes the client. The Agents tab shows every client in one template: its name, one or two sentences, and its HTTP calls. A file with a missing field is left out, and the page says why.

```json
{
  "id": "curl",
  "name": "curl",
  "icon": "⌘",
  "reads": "no read",
  "sends": "text, when it wants",
  "sentences": "Any program sends text with one HTTP call. It does not read the handbook.",
  "calls": [
    { "method": "POST", "address": "/agents/<name>", "does": "registers", "kind": "register" },
    { "method": "POST", "address": "/text/<name>/<agent>", "does": "sends text", "kind": "send",
      "test": "Run this where the script runs:",
      "testCommand": "curl --data-binary \"test\" \"<server>/text/<name>/<agent>?test=1\"",
      "help": "Nothing after 1 minute? The agent must be registered with `\"does\": \"send\"` or `\"does\": \"both\"`." }
  ],
  "command": "curl --data-binary 'A first note for the handbook.' <server>/text/<name>/my-notes",
  "by": "gcontext",
  "pick": true
}
```

| Field | Value |
| --- | --- |
| `id` | The name of the client: the name of its folder, and `client` of the register. Letters, digits, `.`, `_`, and `-`. |
| `name`, `icon` | What a person sees. |
| `reads`, `sends` | A few words each, for the card of a client. |
| `sentences` | One or two sentences: what the client does, in plain words. |
| `calls` | The HTTP calls. Each has `method` (`GET`, `POST`, or `PUT`), `address` (with the blanks `<name>` and `<agent>`), `does` (a few words), and `kind`: the kind of the log, `register`, `start`, `read`, or `send`. A call can also have [the texts of the Test](test.md). |
| `command` | The command to copy, with the blanks `<server>`, `<name>`, and `<agent>`. A new line separates two commands. A command with `<agent>` gets a name field above it on the page. |
| `commandNote` | Optional. One line above the command of a client with steps: when to use the command. For example "No plugin? Use gcontext connect, with gcontext installed on this machine:". |
| `by` | Who made the client, for example `gcontext`. |
| `pick` | `true`: the client shows in Add agent. |
| `actions` | Optional. What a person does on the page, on the card of each agent of the client, as numbered steps. See [The actions of a client](actions.md). |
| `steps` | Optional. What a person does where the agent runs, for example in Claude Code, as numbered steps. See [The steps of a client](steps.md). |
| `where`, `line`, `read`, `write`, `mark` | Optional. The card of an agent on the Agents tab: see [The card of an agent](card.md). |
| `off` | Optional. One line: how a person turns off an agent of the client where it runs, with the blank `<name>`. Remove handbook shows it under each agent. |
| `pickFirst`, `prefix`, `local`, `registerDefault`, `sessionType`, `commands`, `public`, `doorSend`, `ready`, `start` | Optional. The declared fields: see [The declared fields](declared.md). |
