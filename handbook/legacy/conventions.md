# The conventions of a client

A handbook on a server (`gcontext serve`, [server.md](server.md)) takes in text from any agent. This file is the contract between the server and the agents.

- An **agent** is anything that works with AI and connects to gcontext, also a plain process. For example "Claude Code on the MacBook in gtasks", or "my notes script".
- A **client** is a way to connect that follows these conventions. For example "Claude Code", "curl", or a script. Anyone can write one. gcontext does not install it.

An agent does three things with its client: it registers, it reads the handbook, and it sends text. How and when it does them is free. Each call is one HTTP request, so `curl` is enough.

The base input of a handbook is **text**: the information. Two richer types stay as extras on top: the Claude Code record (`POST /records`, from a client of the session type `claude-code-record`, such as `claude-code` of `gcontext connect`) and the session package (`PUT /packages`, a handbook with the reader `package`). See [server.md](server.md).

The examples use a handbook `myproject` and an agent `notes-script`. Set the address of your server first:

```text
SERVER=https://example-host.TAILNET.ts.net
```

## 1. Register

`POST /agents/<name>`, with a JSON body. The server keeps the agent in `~/.gcontext/<name>/agents/<agent>.json`.

```text
curl -X POST "$SERVER/agents/myproject" -H 'content-type: application/json' \
  -d '{"id":"notes-script","label":"My notes","client":"curl","does":"both"}'
```

| Field | Value |
| --- | --- |
| `id` | The name of the agent in the addresses. Letters, digits, `.`, `_`, and `-`. It starts with a letter or a digit. |
| `label` | Optional. The name that a person sees, up to 80 characters. The default is `id`. |
| `client` | The name of the client, with the same characters as `id`. For example `curl` or `my-notes-script`. `claude-code` is the client of `gcontext connect`. A name that is not in the catalogue is fine: the Agents tab shows its calls by what it does. |
| `does` | `read`, `send`, `both`, or `none`. After the register, the person changes it with the switches Read and Write on the card of the agent ([The card of an agent](#the-card-of-an-agent)). `none`: both are off, and the agent stays registered. |
| `project` | Only for a client of the session type `claude-code-record` (`sessionType` of its client file), such as `claude-code`: the project folder on the machine of the agent, as an absolute path. The server uses it as a name only. |

The answer is 200 with the agent file. A handbook takes many agents. A second register with the same `id` replaces the agent file of that agent, with the `does` of its body. A register with no `client` (`gcontext connect`) keeps the `does` of the file.

| Answer | When |
| --- | --- |
| 200 | The server keeps the agent file. |
| 400 | The body is not JSON, or a field does not fit. `error` says which field. |
| 403 | The request has the `Origin` of another site. A page of another site must not register through the browser of a person. A request with no `Origin` (curl, a script) passes. |
| 404 | No handbook `<name>` on the server. |
| 409 | `project` is the project folder of an agent of another handbook. One folder goes to one handbook: remove that agent first. |

A body with no `client` is the body of `gcontext connect`: `{"id", "label", "project"}`. The server writes the agent file of the client with `registerDefault` in its client file (`claude-code`) that reads and sends, as before.

### Remove an agent

`DELETE /agents/<name>/<agent>`. The server deletes the agent file and the log of the agent (`seen/<agent>.json`), nothing else: the sessions that the agent sent stay in Sessions. After it, the server refuses the calls of the agent as for an agent that did not register. The Remove button of the Agents tab uses it.

```text
curl -X DELETE "$SERVER/agents/myproject/notes-script"
```

| Answer | When |
| --- | --- |
| 200 | `{"removed": "<agent>"}`: the agent file and its log are gone. |
| 403 | The request comes with the `Origin` of another site: a page of another site may not remove an agent. |
| 404 | No handbook `<name>`, an agent ID that does not fit the name rules, or no agent `<agent>`. |

### Remove a handbook

`DELETE /handbooks/<name>` with the body `{"confirm": "<name>"}`. The name in the body must be the name of the handbook. The server ends the logins of the public door of each agent of the handbook, deletes the handbook folder when gcontext made it, and deletes the state folder `<data folder>/<name>/` last. There is no way back. All checks run before the first delete. The Remove handbook block of the Agents tab uses it. `gcontext serve` and `gcontext viewer` answer it. [server.md](server.md#remove-a-handbook) says what goes and what stays.

```text
curl -X DELETE "$SERVER/handbooks/myproject" -H 'content-type: application/json' -d '{"confirm":"myproject"}'
```

| Answer | When |
| --- | --- |
| 200 | `{"removed": "<name>", "handbook": "deleted" \| "left", "handbookPath": "<path>", "agents": [{"id", "label", "project"}]}`. `handbook` says whether the handbook folder went or stayed in its place. `agents` lists the agents that were connected, with the project folder of an agent that sends Claude Code records. |
| 400 | The body is not JSON. |
| 403 | The request comes with the `Origin` of another site: a page of another site may not remove a handbook. |
| 404 | No handbook `<name>` on the server. |
| 409 | `confirm` is not the name of the handbook, or a capture runs (the `lock` file of the state folder). |
| 500 | A delete failed. While the state folder is there, the handbook stays on the server, so you can remove it again. |

### The rules

The agent of the person reads and saves the rules of a handbook that the person approved: the first rules of a handbook of Start a handbook, and any change later. The main server only, not the public listener.

`GET /rules/<name>` answers `{"text": "<rules.md>", "version": "<12 hex>"}`, or `{"text": null, "version": null}` while the handbook has no rules. The version is the start of the sha256 of the text.

`PUT /rules/<name>` replaces the whole text of `rules.md` with the body. The header `if-match` names the version that the agent read. The first save of a handbook with no rules sends `if-match: none`, or no header. `?agent=<id>` names who saved.

```text
curl -sS "$SERVER/rules/myproject" | jq -r '.version, .text'
curl -sS -X PUT "$SERVER/rules/myproject?agent=notes-script" -H 'if-match: 9a1b894b75e3' -H 'content-type: text/markdown' --data-binary @rules.md
```

| Answer | When |
| --- | --- |
| 200 | `{"saved": "<name>", "keep": [ids], "drop": [ids], "version": "<new version>"}`: `rules.md` has the text. |
| 400 | The body is empty, or the text does not read as the Rules page saves it: no keep line, an ID of a line of gcontext (`in-handbook`, `secret`, `data-elsewhere`), the old form, or an ID twice. Or the agent ID is not a name. |
| 403 | The request has the `Origin` of another site. |
| 404 | No handbook `<name>` on the server. |
| 409 | The version is not the version of the current rules (also `none` when the handbook has rules): read them again, then save the whole text. Or a capture runs. |
| 428 | No `if-match`, and the handbook has rules. |

A save that replaces the rules with another text keeps a record: the text before and after. The Changes list of the Handbook tab shows it as "rules changed, by <agent>" ("an agent" with no `?agent`), with an Undo. The first save keeps no record. A save from the Rules page keeps none either.

## 2. Read

An agent reads through the MCP door, with its name in the address: `POST /mcp/<name>/<agent>`. It speaks JSON-RPC 2.0, and each request stands alone: no session, no `initialize` first. Call `tools/call` with one of three tools to read. The door also has four write tools, for an agent with Change files on: see [Direct changes](#direct-changes).

```text
curl -X POST "$SERVER/mcp/myproject/notes-script" \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read","arguments":{"path":"index.md"}}}'
```

The `accept` header must name both types. The text of the answer is in `result.content[0].text`. Its first line names the file and its lines:

```text
index.md: lines 1-5 of 5

# myproject
...
```

| Tool | Arguments | What it gives |
| --- | --- | --- |
| `list` | `folder`, optional: the root by default | The guide `index.md` first, then the folders and the files. |
| `read` | `path`, and optional `offset` and `limit` (up to 2000 lines) | The lines of one file. |
| `search` | `words` | The lines that hold all the words, as `path:line: text`. |

The door of an agent of a client that declares `doorSend` ([The declared fields](#the-declared-fields)) has a fourth tool, `report`, when the agent sends and the handbook has no `evidence`. It is the send below, as a tool: see [Send with the tool report](#send-with-the-tool-report).

The door refuses `..`, an absolute path, a hidden file, a link that leads out of the handbook, and the `exclude` paths of `settings.json`. It checks the register: an agent that did not register gets 404 with the register line. For an agent with its Read off (`"does": "send"` or `"none"`), the door still starts: `initialize` and `tools/list` answer as always, so the client shows no failed server. Each tool but `report` answers a tool error: "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab." `POST /mcp/<name>`, with no agent, still answers, for the agents of an earlier `gcontext connect`; there the server does not know who reads. A plain read address with no MCP comes later.

### Direct changes

An agent can change the handbook files directly, for example to move many files and folders in one talk with the owner. The owner turns on the switch **Change files directly** on the card of the agent, on the Agents tab, under "You allow". It is off by default. Only an agent that reaches the door has the switch: a chat app with copy and paste has none. The Change dialog of the Handbook tab has the link **Edit with an agent**: it lists these agents, each with its switch. With one switch on, it shows the edit prompt to paste into that agent.

The door always lists four write tools. They change files only through `POST /mcp/<name>/<agent>`, for an agent with Change files on. For an agent with the switch off, each one refuses with one line: turn it on in the viewer. `POST /mcp/<name>`, with no agent, never changes a file.

| Tool | Arguments | What it does |
| --- | --- | --- |
| `write` | `path`, `text` | Writes the whole text of a file. A new path makes the file and its folders. |
| `edit` | `path`, `old`, `new` | Replaces the exact text `old` with `new`. `old` must be in the file one time. |
| `move` | `from`, `to` | Moves a file or a folder to a path that does not exist yet. |
| `remove` | `path` | Removes a file, or a folder with all its files. |

A folder with no file after a move or a remove goes too. The write tools have the limits of the read tools (`..`, an absolute path, a hidden file, a link, the `exclude` paths), and they refuse a change that changes or removes a line that `protect` of `settings.json` names. They refuse a folder that holds a hidden, excluded, or linked entry.

Each change has a record in `~/.gcontext/<name>/changes/<id>/`: `change.json` (the time, the agent, the kind: new, changed, moved, or removed, and the paths) and the files before and after the change. The server saves the record before the files change. The button **Changes** of the Handbook tab lists them by day, newest first, with the accepted proposals, and each direct change has **Undo**. An accepted proposal has no Undo. Undo of one change works only while its files are still as that change left it. Else it says: "Changed again later. Undo the newer change first."

A move or a remove updates the fact index with no model call, when no capture or build runs at that moment. Else the next build reads those files. When the fact index is behind after direct changes, the Handbook tab offers **Update the fact index** to read the changed files again. Accept works as before: a proposal whose lines moved fails at Accept.

## 3. Send

`POST /text/<name>/<agent>`. The body is the text, in UTF-8. The server reads the body as text, whatever its content type.

```text
curl --data-binary 'A first note for the handbook.' "$SERVER/text/myproject/notes-script?title=First%20note"
```

To send a file, put `@` before its path: `--data-binary @meeting-notes.md`. The file must exist in the folder where you run curl, else curl says `Failed to open`. Use `--data-binary`. A plain `-d` drops the line breaks of a file.

| Query | Value |
| --- | --- |
| `title` | Optional. One line: the title of the row. Without it, the row shows the first line of the text. |
| `id` | Optional. The session ID: letters, digits, `.`, `_`, and `-`, up to 128 characters. It starts with a letter or a digit. Without it, the server makes one from the time and a random part, for example `2026-11-12T10-15-00-123Z-3f9c2a7b1e04`. |
| `test` | Optional. Only `1`: a test send. The server checks the send as any send and counts it in the log of what the server saw, but it writes nothing, so the text never shows in Sessions. The Test of an agent on the Agents tab uses it. |
| `ready` | Optional. The ready mark of automatic capture: one short word, the reason, for example `ended`. See [The ready mark](#the-ready-mark). |

The answer is JSON: `{"session": "<id>", "state": "new"}`, or `{"error": "<why>"}`.

| Answer | When |
| --- | --- |
| 201, `"state": "new"` | The server keeps the text as a new session. |
| 200, `"state": "test"` | `?test=1`, and the send passed every check. Nothing is written. |
| 200, `"state": "unchanged"` | The session `id` has the same text and title already. Nothing changes. |
| 400 | The text is empty or only spaces, it is not UTF-8, the `id` does not fit, the title is not one line, or `test` is not `1`. |
| 403 | The Write of the agent is off: `"does": "read"` or `"none"`. The server keeps nothing. |
| 404 | No handbook `<name>`, or the agent did not register. The message gives the register line. |
| 409 | The session `id` has another text or title. Nothing changes: send the new text with a new `id`. Also: the handbook has `evidence` in `settings.json` (see below). |
| 413 | The text is longer than 200,000 characters. |

What the server does with a text:

- It keeps the text as a session package with one part, in `~/.gcontext/<name>/text/<session>.json`. The time of the receive is the start of the session.
- The session is done at once. Its row shows as new in the viewer and in `gcontext inbox`, next to the other sessions of the handbook, and a person can capture it. `since` of `settings.json` applies to it, as to every session.
- A send is written one time, as a session package. One send of a session at a time: two sends of the same new session give one 201 and one 200.
- No model call. A person still captures the session and accepts each proposal.

Limits of a text:

- 200,000 characters at most. That is the size of one extraction call. A longer text would fail at the capture, so the send refuses it. Split it into more sends.
- A handbook with `evidence` in `settings.json` takes no text. A keep line with `evidence` needs a quote from a part of a kind, and a text has no kind of part, so the capture would drop every piece. The send says so.

### The ready mark

A client says when a session is ready with `?ready=<reason>` on a send that it already makes: the text send `POST /text/<name>/<agent>`, or the record send `POST /records/<name>/<agent>` of a Claude Code agent. The reason is one word of small letters, digits, and `-`, up to 32 characters, for example `ended`. The server does not ask why.

```text
curl --data-binary 'The notes of the meeting.' "$SERVER/text/myproject/notes-script?id=meeting-1&ready=ended"
```

- The answer adds `"ready": "queued"` when the agent has the switch **Capture and accept by itself** (Automatic capture) on, and `"ready": "off"` when it has not. With the switch off, the server keeps nothing, so a later switch on does not capture old sends. A test send keeps no mark. A reason that does not fit gets 400.
- The switch is on the card of the agent on the Agents tab, off by default. It shows only for a client that declares `ready` in its client file ([The declared fields](#the-declared-fields)), and only for an agent that sends. The agent file keeps it as `"automatic": true`. A new register of the agent keeps it.
- The server keeps each mark as a file in `<state folder>/ready/`. One worker for the whole server takes the marks of every handbook, the oldest first, one at a time. A mark that comes while a capture or a write runs waits.
- For each mark the worker runs the flow of the viewer: the preview, the capture of the messages after the last capture, then the Accept of the proposal. The handbook changes with no click. The capture folder gets `automatic.json` with the reason and the agent.
- A mark with no new message since the last capture, of a discarded session, or of an agent whose switch is off now, starts nothing. A refusal (no first fact index, the lock of another process, rules that changed, a file that changed after the proposal) ends the mark with its message, and the row of the session shows it. It does not loop: the next mark of the session tries again.
- The mark ends in `<state folder>/ready/done/` with its result. Nothing is deleted.

### Send with the tool report

A chat app that reads through the door cannot make a plain HTTP call. For it, the door of a client that declares `doorSend` has the tool `report`, for an agent that sends (`"does": "send"` or `"both"`), in a handbook with no `evidence`. The client "Chat app, connector" declares it. A chat calls it with `tools/call`, as the read above, with the name `report` and these arguments:

| Argument | Value |
| --- | --- |
| `text` | The text of the session. Required. |
| `title` | Optional. As `title` of the send. |
| `id` | Optional. As `id` of the send: the same `id` with the same text makes no second session, and another text with the same `id` is refused. |
| `test` | Optional. `true`: the check of the send, as `?test=1`. It writes nothing and counts a send. |

`report` goes through the same code as `POST /text/<name>/<agent>`: the same checks, the same limits, the same session, and the same log of a send. A refusal is a tool error with the words of the send. Its description, which the chat reads, holds the purpose and the keep and drop lines of `rules.md`. Its annotation `readOnlyHint` is `false`, so Claude asks the person before it sends.

## What the server saw

The server keeps a log of the calls of each agent, in `~/.gcontext/<name>/seen/<agent>.json`: for each kind of call, the last time and the count. The Agents tab of the viewer shows it next to each call of the client. That is the proof that a client works, and the client needs no extra call for it.

| Kind | The calls |
| --- | --- |
| register | `POST /agents/<name>` |
| start | The start hook of a Claude Code agent of the plugin or of `gcontext connect`: `POST /hooks/<name>/<agent>` with `SessionStart`. |
| read | A `tools/call` of `list`, `read`, or `search` through `POST /mcp/<name>/<agent>` (or `POST /mcp/project` of the plugin). For a Claude Code agent, the read hook of the read tool (`PostToolUse`) counts its reads, and the door counts only its list and search. |
| send | `POST /text/<name>/<agent>`, `POST /records/<name>/<agent>`, and a call of the tool `report` of the door that passes. |

A refused call is not logged, and the status line is not logged. Before the first logged call, the tab takes the time of the agent file for the register, and the time of the newest record or text of the agent for the send.

## A client file

The catalogue of the viewer has one folder for each client, in `clients/` of the gcontext repo: `clients/<id>/`, with its file `client.json`. The Agents tab shows every client in one template: its name, one or two sentences, and its HTTP calls. A file with a missing field is left out, and the page says why.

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
| `calls` | The HTTP calls. Each has `method` (`GET`, `POST`, or `PUT`), `address` (with the blanks `<name>` and `<agent>`), `does` (a few words), and `kind`: the kind of the log, `register`, `start`, `read`, or `send`. A call can also have the texts of the Test, below. |
| `command` | The command to copy, with the blanks `<server>`, `<name>`, and `<agent>`. A new line separates two commands. A command with `<agent>` gets a name field above it on the page. |
| `commandNote` | Optional. One line above the command of a client with steps: when to use the command. For example "No plugin? Use gcontext connect, with gcontext installed on this machine:". |
| `by` | Who made the client, for example `gcontext`. |
| `pick` | `true`: the client shows in Add agent. |
| `actions` | Optional. What a person does on the page, on the card of each agent of the client, as numbered steps. See below. |
| `steps` | Optional. What a person does where the agent runs, for example in Claude Code, as numbered steps. See [The steps of a client](#the-steps-of-a-client). |
| `where`, `line`, `read`, `write`, `mark` | Optional. The card of an agent on the Agents tab: see [The card of an agent](#the-card-of-an-agent). |
| `off` | Optional. One line: how a person turns off an agent of the client where it runs, with the blank `<name>`. Remove handbook shows it under each agent. |
| `pickFirst`, `prefix`, `local`, `registerDefault`, `sessionType`, `commands`, `public`, `doorSend`, `ready`, `start` | Optional. The declared fields: see [Write a client](#write-a-client). |

The Test of an agent on the Agents tab has one line for each row of its card, Read and Write. The texts of a line come from the call of its row. The server first checks its own part, and gives the start time. A line says "✓ came <time>" when the server sees its call after the start. These optional fields of a call give the texts of its line:

| Field | Value |
| --- | --- |
| `test` | One sentence: what the person does so that the call comes. Without it, the line shows the via line of its row. |
| `testCommand` | A command to copy under the sentence, for example the curl line of a test send with `?test=1`. |
| `help` | What to check when the call does not come within 1 minute, with the command to run. |

The three texts take the blanks `<server>`, `<name>`, `<agent>`, `<project>` (the project folder of a Claude Code agent), and `<public>` (the public address of the server, `GCONTEXT_PUBLIC_ADDRESS`), and the page fills them. A part in backticks shows as code. A client file without these fields loads as before.

### The actions of a client

A client whose agent is a person at a chat app does its calls from the page. Its file lists them in `actions`. The Agents tab draws them on the card of each agent of the client, as numbered steps under the Read and the Write row. A client with actions needs no command: a person adds its agent with a name on the page, and the page registers it with `"does": "both"`.

| Field | Value |
| --- | --- |
| `title` | The step, in a few words. |
| `button` | The text of its button. |
| `copy` | A `GET` address. The page asks it, and copies the answer. |
| `info` | Optional. A `GET` address. The page asks it, and shows the answer as one line under the step. An answer that fails shows nothing. |
| `paste` | A `POST` address. The page shows a box, and sends its text to the address as the body. |
| `note` | Optional. One sentence under the step. |
| `after` | Optional. A quiet line after the step. |
| `warn` | Optional, for `paste` only: `start`, the start of a text that is pasted by mistake, and `text`, the warning that the page shows then. |

An action has `copy` or `paste`, not both. The addresses take the blanks `<name>` and `<agent>`.

The client `chat-copy` uses three addresses of its own under its prefix `/chat`, with the agent in them:

| Address | What it gives |
| --- | --- |
| `GET /chat/<name>/<agent>/start` | The handbook as one text to paste into a chat: the purpose, how to read it, the guides, then the other files, each after a line `FILE: <path>`, whole, within 40,000 characters. The files that do not fit are listed at the end. The log counts it as `start`. |
| `GET /chat/<name>/<agent>/report` | The report prompt, from `rules.md`: the chat writes a report of what the chat found, by the keep, drop, and writing lines. Not logged. |
| `GET /chat/<name>/<agent>/fit` | One line: how many files of the handbook fit in the handbook text, for example `All 9 files fit.` The `info` of the copy step. Not logged. |

The report goes back with the send of the conventions, `POST /text/<name>/<agent>`. The agent must be an agent of `chat-copy`, registered to read.

The clients of gcontext are `chat-copy` (a chat app, copy and paste, [clients/chat-copy/](../../clients/chat-copy/README.md)), `claude-code` (the Claude Code plugin gcontext, or `gcontext connect`, [clients/claude-code/](../../clients/claude-code/README.md)), `connector` (a chat app, connector, for claude.ai through the public listener, [clients/connector/](../../clients/connector/README.md)), and `curl` ([clients/curl/](../../clients/curl/README.md)). All four show in Add agent. Start a handbook makes a handbook for `claude-code` (`start`). A handbook with no agent also shows the card of its reader: "Package inbox" for the reader `package`, and "Claude Code, local folder" for a handbook of `gcontext init` on one machine. A reader is not a client: these two blocks come from the core, next to their readers.

## Write a client

A client of the catalogue is one folder in `clients/` of the gcontext repo. A client that only sends text, as `curl`, is a folder with a `client.json` and a `README.md`: the core does not change. A client that answers addresses of its own, or adds a command to `gcontext`, adds its code to the folder and one line to `clients/index.ts`.

```text
clients/<id>/
  client.json   the description: the card, the calls, the steps, and the declared fields below
  README.md     what it is, and how to use it, for a person
  server.ts     optional: the addresses under the prefix of the client
  cli.ts        optional: the commands that the client adds to gcontext
  prompts/      optional: its prompt texts, with {{...}} blanks that its code fills
```

### The steps of a client

A client whose agent a person sets up by hand, for example a Claude Code plugin, lists the steps in `steps`. The person does them where the agent runs, not on the page. The Agents tab draws them as numbered steps in Add agent, on the card of a client with no agent yet, and in How it was set up on the card of an agent, with a Copy button for each command. When a step has the blank `<agent>`, a name field above the steps fills it. That field sends nothing and registers nothing: the agent registers itself. An empty field fills `<agent>` with the name that the field shows in grey. The `command` of the client shows under the steps, after the line `commandNote` of the client file, else "Other way, with gcontext installed on this machine:". A command with the blank `<agent>` gets a name field above it, which fills the blank. No step shows as done before a Connect. A folder of the waiting list that asked before the page opened shows under one folded line with a quiet Connect.

| Field | Value |
| --- | --- |
| `title` | The step, in a few words. |
| `command` | Optional. A text to copy, with the blanks `<server>`, `<name>`, `<agent>`, and `<public>`. A new line is a new line of the text. `<public>` is `GCONTEXT_PUBLIC_ADDRESS` of the server; with no such value, the page shows a line that says the server has no public address, not the command. |
| `note` | Optional. One sentence under the step. A part in backticks shows as code. |
| `list` | Optional. A `GET` address under the prefix of the client, with no blank: the waiting list. See below. |
| `ignore` | Optional, with `list` only. A `POST` address under the prefix of the client, with no blank. |

`steps` and `actions` are two fields: the steps are what a person does where the agent runs, and the actions are what the page does. The loader checks both, and a client file with a step that does not fit is left out with its reason.

#### The waiting list of a step

An agent that knows only the server, for example the Claude Code plugin, cannot register itself with a handbook. Its server.ts keeps the agents that did the steps and wait for a handbook, and the step with `list` shows them. The page asks the `list` address every 2 seconds. The answer is:

```json
{"waiting": [{"project": "/Users/me/Documents/projects/gtasks", "machine": "macbook", "first": "2026-11-13T10:00:00.000Z", "last": "2026-11-13T10:00:08.000Z"}]}
```

| Field of an item | Value |
| --- | --- |
| `project` | The project folder on the machine of the agent, an absolute path. It is the key of the item. |
| `machine` | The name of the machine. |
| `last` | When the agent last asked, as an ISO time. The page shows "opened 8 seconds ago". |
| `first` | Optional. When the agent first asked. |

The page shows each item with an agent name field (the machine and the folder name, for example `macbook-gtasks`), a button **Connect to <handbook>**, and a quiet button **Ignore**. Connect is the register, `POST /agents/<name>` with the ID of the field, the client, `"does": "both"`, and, for a client of the session type `claude-code-record`, `"project"`. Ignore posts `{"project": <the folder>}` to the `ignore` address. With an item on the list, the steps before it show as done. After Connect, the page opens the Test of the new agent. The list should leave out a folder that has an agent now, so Connect takes the item off; the Claude Code client does that with the tool `projectAgent`.

### The card of an agent

The Agents tab shows one card for each agent. The top line has the icon of the kind, the name of the agent, and one sentence of where it works. Then two rows, the same for every kind: "← Read" (how the agent gets the handbook) and "→ Write" (how it sends to the handbook). Each row has one sentence of what happens, a grey line with the way it happens, and on the right "last <time>", the last time that the server saw the call of the row, or "never". A card has no status word: the server sees only calls and their times. The title is the label of the agent, with its ID as a quiet second name when the two differ. Each row has a switch at the right, after "last <time>": Read and Write. A switch writes `does` in the agent file. A row that is off shows "Off: <what stops>" and a grey line, and no time. With both off, the title shows "Paused", and the agent stays registered. Under a hairline and the small label "You allow" come the switches of the agent: Capture and accept by itself, Change files directly, and Copy in the project folder, each with its line of what it does. Capture and accept by itself needs Write; the other two need Read. While its flow is off, such a switch is grey and disabled, its line says "Turn on Read to use this." or "Turn on Write to use this.", and its saved value stays. A refused save puts the switch back and shows the error. These optional fields of `client.json` give the texts:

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

The quiet menu "⋯" of a card has How it was set up (the steps of the client, or its command, and the Details with the addresses of the calls), Test the connection, and Remove agent. Add agent, above the cards, shows each kind with its icon, its name, and its line; the picked kind shows its two rows, then the name field and Add, or its steps.

### The declared fields

The core never checks a client by its name. What a client needs from the core, it declares in its `client.json`, next to the fields of [A client file](#a-client-file):

| Field | Value |
| --- | --- |
| `prefix` | The address prefix that the client owns, for example `/chat`. Its `server.ts` answers every address under it. |
| `local` | `true`: `gcontext viewer` also answers the addresses of the prefix, for a local handbook. `gcontext serve` always does. |
| `pickFirst` | `true`: a page that offers the clients as cards picks it at the start. Start a handbook offers no cards since 2026-11-16. |
| `registerDefault` | `true`: a register with no `client` (an earlier `gcontext connect`) and an agent file of schema 1 mean this client. Only one client may set it: `claude-code` does. |
| `sessionType` | What its agents send: `text` (the default, `POST /text`) or `claude-code-record` (`POST /records`). The agent file of a `claude-code-record` client has a `reader`, a `load` preset, and an `add` preset, and its register needs `project`. |
| `commands` | The commands that the client adds to `gcontext`, from its `cli.ts`. Each has `name`, `words` (the count of its words), `options` (the names of its `--options`), `usage` and `about` (its lines in `gcontext --help`), and `optionsHelp` (optional, one line under the commands). |
| `info`, on an action | A `GET` address. The page asks it, and shows the answer as one line under the step. |
| `list` and `ignore`, on a step | The waiting list of the client and its Ignore address. See [The waiting list of a step](#the-waiting-list-of-a-step). |
| `public` | `true`: the public listener of `gcontext serve` serves the door of its agents, `POST /mcp/<name>/<agent>` ([server.md](server.md#the-public-listener)). Its agent is a chat on another site that cannot register itself, so the page registers it by name, and the card of the agent shows the steps of the client after the register, in How it was set up, with `<public>`, `<name>`, and `<agent>` filled. |
| `doorSend` | `true`: the door adds the tool `report` for its agents that send, in a handbook with no `evidence`. See [Send with the tool report](#send-with-the-tool-report). |
| `ready` | The reasons of the ready marks of the client, each with the words that the viewer shows after "automatic, ", for example `{"ended": "the conversation ended"}`. A client with `ready` gets the switch Capture and accept by itself (Automatic capture) on the card of each agent that sends. A client with no `ready` sends no mark and shows no switch. See [The ready mark](#the-ready-mark). |
| `start` | `true`: Start a handbook of the viewer makes the handbook for the agents of this client, and its `server.ts` exports `start` (below). Needs a `prefix`. The first client with `start` is the one: `claude-code` sets it. |
| `copy` | `true`: the client can keep a read-only copy of the handbook on the machine of an agent. Each agent of the client gets the switch Copy in the project folder on its card, off by default; the agent file keeps it as `"copy": true`, and the tool `agent` gives it as `copy`. The client reads it on its server and does the copy itself, for example `claude-code` ([its README](../../clients/claude-code/README.md#the-handbook-copy)). |

### server.ts

`server.ts` exports one function, `route(request, response, tools)`. The core calls it for every request whose address is the prefix of the client or under it. It answers with `response`, as a plain Node.js handler. An error that it throws gets the status of the error and its message as JSON: `{"error": "..."}`. A route that answers nothing gets 404.

The core gives it these tools, and only these. A new tool comes only when a client needs it.

| Tool | What it does |
| --- | --- |
| `handbookFiles(name)` | The text files of the handbook that the door shows (no exclude path, no hidden file, no link out), in path order, with their text. |
| `rules(name)` | The parsed lines of `rules.md`: `purpose`, `top`, `keep`, `drop`, `writing`. No `rules.md`: `undefined`. |
| `kickoffRules(name)` | The whole text of `rules.md` while the handbook was made by Start a handbook, has rules, and has no accepted capture. Else `undefined`. For the kickoff text at the start of a session. |
| `handbookVersion(name)` | The version of the files of `handbookFiles`, from their paths, sizes, and change times, and the exclude paths. It reads no file. |
| `agent(name, id, need)` | The check of an agent: registered, of this client, and it does `need` (`read` or `send`). Else it throws 404, 409, or 403. It gives `{id, label, does, copy, reads, sends}`: `copy` is the switch Copy in the project folder, `reads` and `sends` the switches Read and Write. A client whose agent calls by itself answers a quiet nothing when its flow is off, so the session of the agent shows no error: the hooks of `claude-code` answer `{}` with Read off. |
| `seen(name, agent, kind)` | The log of what the server saw: one call of the agent (`start`, `read`, or `send`). |
| `sameOrigin(request)` | `false` when the request has the Origin of another site. |
| `error(status, message)` | An error with an HTTP status, to throw. |
| `readBody(request, limit)` | The body of a request, up to `limit` bytes. Over it: 413. |
| `claudeCodeLoad(name, agent, start)` | For a client of the session type `claude-code-record`: the check of the agent, then a function that answers one Claude Code hook input with the load of the Claude Code reader of the core. `start` gives the start text of each load preset, by name. |
| `projectAgent(project)` | The agent of this client for a project folder, over all the handbooks of the server: the agent of the session type `claude-code-record` whose project is the folder or contains it, the longest project first. `{name, agent}`, or `undefined`. |
| `file(key)` | One JSON file of this client for the whole server, `<data folder>/.server/<client>-<key>.json`, with `read()` (`undefined` for a missing file) and `write(value)`. `key` is small letters, digits, and `-`. For example the waiting list of the Claude Code client. |

`server.ts` can also export `start(handbook, tools)`, for a client with `start` in its client file. The Start box of the Agents tab of a handbook of Start a handbook calls it (the action `handbook-start`). `handbook` has `name`, `server` (the address that the Agents tab uses in its commands), `reserved` (the IDs that a line of `rules.md` must not use), and `since` (when the handbook was made). It gives `{prompt, plugin}`: the prompt for the agent with every blank filled, and `true` when the client saw its agent ask from a folder that is not connected yet, since the handbook was made. The type is `ClientStart`.

`tools` has no write for a handbook. A client sends through the addresses of the core, for example `POST /text/<name>/<agent>` from its page. The type of `tools` is `ClientTools` in `src/gateway/agents/clients.ts`: `server.ts` imports only the type, so it never loads a second copy of the core.

### cli.ts

`cli.ts` exports `run(command, words, options, tools)` and, optional, `off(name, tools)`. gcontext checks the words and the options of a command of the client file first, as for its own commands, then calls `run`, and prints the text that it gives. `gcontext load <name> --off` calls `off` of each client: it gives the text to print, or `undefined` when the client has nothing on for that handbook. The tools are `CliTools` in `src/gateway/agents/clients.ts`: the state folder of a handbook, a JSON write, the settings of a Claude Code project, the load events and the status line of the Claude Code reader, the parse of an agent file, and the names of the MCP door.

### The static list

`clients/index.ts` imports the `server.ts` (`SERVERS`) and the `cli.ts` (`COMMANDS`) of each client, by its ID, as one function each: `() => import("./<id>/server.js")`. `npm run check` checks every `.ts` file of `clients/`.

### The rules

- A prefix is `/` and one name. A prefix of the core (`/agents`, `/text`, `/records`, `/mcp`, `/packages`, `/rules`, `/workspace`, `/assets`, `/fs`, `/src`, `/node_modules`), or a prefix that a client before it owns (by folder name), leaves the client out.
- A command of `gcontext` itself, or a command that another client adds, leaves the client out. So does a second `registerDefault`.
- A broken client is left out with its reason, and the others go on: a `client.json` that does not read (the Agents tab says why), a prefix with no `server.ts` in `clients/index.ts`, a `server.ts` with no `route`, or a `server.ts` or `cli.ts` that throws when it loads (the server or the command says why on its error output).
- A client writes nothing outside the tools: no file of the handbook, of the state folder, or of the data folder. Its sends go through the addresses of the core. Its own state for the whole server goes through the tool `file`.
- The proof of a client is an E2E proof in `tests/e2e/`, with its script in `package.json`, for example `"e2e:chat": "node --import tsx tests/e2e/chat-copy.ts"`. It runs the real `gcontext serve` with temporary folders, writes the ways it can fail at its top before the code, makes no model call, and writes its artifact in `tests/e2e/artifacts/`. `GCONTEXT_CLIENTS_DIR` gives the server a copy of the catalogue, for example one with your client and no other.

## Trust

The server has two listeners, both on `127.0.0.1`:

- **The tailnet listener**, the port of `gcontext serve`. It has every address of this file and the viewer. It has no sign-in: the tailnet is the gate, and any device on it can register, read, and send.
- **The public listener**, only when `GCONTEXT_PUBLIC_PORT` is set, with the login values or with `GCONTEXT_PUBLIC_NO_LOGIN=1` ([server.md](server.md#the-public-listener)). A tunnel, for example Cloudflare, gives it a name on the internet. It answers only the door `POST /mcp/<name>/<agent>` of an agent of a client that declares `public`, and with the login the OAuth addresses of the chat app. With the login (the normal mode), gcontext is the OAuth server for the chat app: the person signs in with an OpenID Connect provider (Google by default), only an email of `GCONTEXT_ALLOWED_EMAILS` passes, and the chat app gets a token for one door, one handbook and one agent. The door then gets the same 401 for no token, a wrong or old token, a token of another door, an unknown name, and an agent of another client. With no login, the agent name in the address is the secret, and those get the same 404. So the port shows no name. Every other address gets the 404. The server keeps only hashes of the tokens. Cloudflare ends the TLS of the tunnel, so it reads the traffic in clear, also the tokens.

On both, a send cannot change the handbook: a send and the tool `report` write only a session in Sessions, and a person accepts each proposal. The guards are a size limit on the send and the name rules of the agent and the `id`.
