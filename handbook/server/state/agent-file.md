# The agent file

The server keeps each agent of a handbook in `~/.gcontext/<name>/agents/<agent>.json`.

A handbook has many agents. The register (`POST /agents/<name>`) makes the file: Connect on the Agents tab, `gcontext connect`, or any client. A register of a project folder that an agent of another handbook has gets 409.

The file of `gcontext connect` has schema 1. It reads as the client with `registerDefault` in its client file (`claude-code`), and it reads and sends:

```json
{
  "schema": 1,
  "id": "macbook",
  "label": "MacBook",
  "reader": {
    "name": "claude-code",
    "project": "/Users/me/code/myproject",
    "records": "/home/me/.gcontext/myproject/records"
  },
  "load": "index-at-start",
  "add": "whole-session"
}
```

The file of any other client has schema 2: its `client`, and what it `does`:

```json
{
  "schema": 2,
  "id": "notes-script",
  "label": "My notes",
  "client": "curl",
  "does": "send"
}
```

- `does` is `read`, `send`, `both`, or `none`. The switches Read and Write of the card change it. A file of schema 1 gets `does` only when one of the two is off. `automatic`, `changeFiles`, and `copy` are the switches under You allow.
- A schema 2 file of a client of the session type `claude-code-record` also has `reader`, `load`, and `add`. Only such a client has them, and the three come together. A register over a file of `connect` keeps its `load` and `add`.
- The reader belongs to the agent, not to the handbook: "it feels that the reader should be part of the configurable parts that are different for each implementation" (the maintainer). A handbook with a Claude Code agent file reads the records of its agents. Two agents of the same project share one folder. `project` is a path on the machine of the agent: the server uses it as a name only and never opens it.
- A handbook with no Claude Code agent file keeps the reader of `settings.json`. An agent of another client sends text only, so it does not change the reader.
- `load` and `add` are presets, by name. `index-at-start`: the root guide at the start, and the agent opens the other files with the door. `whole-session`: the record goes to the server after each answer. More can come. A second `connect` keeps the presets of the file, so a switch is a change on the server.
- A file that does not read stops only its own agent: its hooks and sends get a plain error, and the other agents go on. `gcontext doctor` and `gcontext list` name it. A new register replaces the file. Such a file may be a Claude Code agent, so it also takes the place of the reader of `settings.json`.
