# The declared fields of a client

The core never checks a client by its name. What a client needs from the core, it declares in its `client.json`, next to the fields of [A client file](form.md):

| Field | Value |
| --- | --- |
| `prefix` | The address prefix that the client owns, for example `/chat`. Its `server.ts` answers every address under it. |
| `local` | `true`: `gcontext viewer` also answers the addresses of the prefix, for a local handbook. `gcontext serve` always does. |
| `pickFirst` | `true`: a page that offers the clients as cards picks it at the start. The viewer offers no such page now. |
| `registerDefault` | `true`: a register with no `client` (an earlier `gcontext connect`) and an agent file of schema 1 mean this client. Only one client may set it: `claude-code` does. |
| `sessionType` | What its agents send: `text` (the default, `POST /text`) or `claude-code-record` (`POST /records`). The agent file of a `claude-code-record` client has a `reader`, a `load` preset, and an `add` preset, and its register needs `project`. |
| `commands` | The commands that the client adds to `gcontext`, from its `cli.ts`. Each has `name`, `words` (the count of its words), `options` (the names of its `--options`), `usage` and `about` (its lines in `gcontext --help`), and `optionsHelp` (optional, one line under the commands). |
| `info`, on an action | A `GET` address. The page asks it, and shows the answer as one line under the step. |
| `list` and `ignore`, on a step | The waiting list of the client and its Ignore address. See [The waiting list of a step](waiting-list.md). |
| `public` | `true`: the public listener of `gcontext serve` serves the door of its agents, `POST /mcp/<name>/<agent>` ([server/public/](../../../server/public/index.md)). Its agent is a chat on another site that cannot register itself, so the page registers it by name, and the card of the agent shows the steps of the client after the register, in How it was set up, with `<public>`, `<name>`, and `<agent>` filled. |
| `doorSend` | `true`: the door adds the tool `report` for its agents that send, in a handbook with no `evidence`. See [Send with the tool report](../../contract/send/report.md). |
| `ready` | The reasons of the ready marks of the client, each with the words that the viewer shows after "automatic, ", for example `{"ended": "the conversation ended"}`. A client with `ready` gets the switch Capture and accept by itself (Automatic capture) on the card of each agent that sends. A client with no `ready` sends no mark and shows no switch. See [The ready mark](../../contract/send/ready-mark.md). |
| `start` | `true`: Start a handbook of the viewer makes the handbook for the agents of this client, and its `server.ts` exports `start` ([server.ts](../code/start.md)). Needs a `prefix`. The first client with `start` is the one: `claude-code` sets it. |
| `copy` | `true`: the client can keep a read-only copy of the handbook on the machine of an agent. Each agent of the client gets the switch Copy in the project folder on its card, off by default; the agent file keeps it as `"copy": true`, and the tool `agent` gives it as `copy`. The client reads it on its server and does the copy itself, for example `claude-code` ([its README](../../../../clients/claude-code/README.md#the-handbook-copy)). |
