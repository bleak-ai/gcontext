# Claude Code

Claude Code works with a handbook that lives on a server (`gcontext serve`). At the start of a session, Claude Code gets the root guide of the handbook and the rules of use, and it opens the other files with the gcontext tools: list, read, and search. After each answer, it sends the whole session. No gcontext code runs on the machine of the agent: the hooks are `curl` calls, and they need `sh`, `curl`, and `jq`. No model call.

There are two ways to add it. The first way is the Claude Code plugin `gcontext`, installed in each project folder: nothing of gcontext is installed on the machine. The second way is `gcontext connect`, on a machine with gcontext installed. Use one way in a project.

## Use it: the plugin

The plugin is in [plugin/](plugin/): its option `server` (`.claude-plugin/plugin.json`), its hooks (`hooks/hooks.json`), and its MCP server `gcontext` (`.mcp.json`). The marketplace `gcontext` is `.claude-plugin/marketplace.json` at the root of the repo. The install ID is `gcontext@gcontext`.

1. In a terminal, in the project folder: `claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=<server>`. It adds the marketplace and turns the plugin on for this project only (`.claude/settings.local.json`), with no question. Do it again in each project folder. Not for the user: a plugin of the user scope makes every folder call the server and show on the Agents tab. The option `server` goes to the user settings, so every project of the machine uses the same server.
2. Open Claude Code in the project. The start shows one line: `gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: <server>`.
3. On the Agents tab of the handbook, in Add agent, Claude Code, the project shows under step 2, with the machine and an agent name. Click **Connect to <name>**, or **Ignore**.
4. Open a new Claude Code conversation in the folder. Test shows the calls.

The plugin knows only the server (`$CLAUDE_PLUGIN_OPTION_SERVER` in the hooks, `${user_config.server}` in `.mcp.json`). The start hook asks `POST /hooks/where` with the project folder (`pwd -P`) and the machine (`hostname -s`); the answer names the handbook and the agent. The start keeps it for the session in `<TMPDIR>/gcontext-plugin-<session_id>` (`<name> <agent>`, or `none`), and the other hooks read only that file, so a server that hangs never slows a prompt. With no file, a hook asks once with 1 second. Then each hook calls the addresses of `connect` with the same scripts. In a project with no agent, the MCP server lists no tool. A project with no agent goes on the waiting list of the server (`waiting.ts`). The MCP server of the plugin is the door by project of the core, `<server>/mcp/project` with the header `x-gcontext-project: ${PWD}`. The Claude Code docs do not name `${PWD}` for a plugin MCP address; a test on Claude Code v2.1.322 showed that it is the folder where Claude Code starts.

Only the start hook prints, once a session: no server option, a project that is not connected, or a server that does not answer within 2 seconds. An ignored project prints nothing. A project with the hooks of `connect` gets nothing from the plugin hooks. No status line: a plugin cannot set one. No hook command has a `${...}` form, because Claude Code fills those itself in a plugin hook.

`hooks/hooks.json` is the output of `pluginHooks` in [cli.ts](cli.ts), so the plugin and `connect` run the same scripts. After a change of a script of `cli.ts`, run `npm run plugin:hooks` ([write-hooks.ts](write-hooks.ts)) to write it again. `npm run e2e:plugin` checks it.

Off: `/plugin disable gcontext@gcontext`. Remove on the Agents tab removes the agent of one project. The server address changes with `claude plugin configure gcontext`.

## Use it: gcontext connect

In the folder of the project, on the machine where Claude Code runs:

```
gcontext connect <server> <name>
```

`<server>` is the address of `gcontext serve`, and `<name>` is the name of the handbook. Options: `--agent <id>` (default: the first part of the host name), `--label <text>`, and `--project <dir>` (default: the current folder).

`gcontext connect`:

1. registers the agent of this machine with the server (`POST /agents/<name>` with no `client`: this client has `registerDefault`, so the agent file has schema 1, as before);
2. adds the MCP door `<server>/mcp/<name>/<agent>` as the local MCP server `gcontext` of the project;
3. writes the hooks of the project in `.claude/settings.local.json` as `curl` calls to the server. The other hooks stay, and the prior status line is saved.

Then open Claude Code in the folder.

Off: `gcontext load <name> --off`. The hooks and the MCP server `gcontext` go, and the prior status line comes back.

## The calls

| Call | When | What it does |
| --- | --- | --- |
| `POST /hooks/<name>/<agent>` | `SessionStart`, `UserPromptSubmit`, `PostToolUse` of the read tool, `PreCompact` | the hook input of Claude Code as the body. The start hook gets the start text (`prompts/index-at-start.md` and the root guide; the kickoff text in a new handbook, see below). The read hook records the read for the status line. Logged: the start and the read. |
| `POST /hooks/<name>/<agent>?status` | the status line, each second | the handbook reads of this turn. Not logged. |
| `POST /hooks/<name>/<agent>?copy=<version>` | `SessionStart` and `Stop`, async, the last hook | the files of the handbook copy, see below. Not logged. |
| `POST /mcp/<name>/<agent>` | a tool call of Claude Code, with `connect` | the MCP door of the core: list, read, search. Read only. |
| `POST /mcp/project` | a tool call of Claude Code, with the plugin | the door by project of the core: the header `x-gcontext-project` names the folder, and the server answers as `/mcp/<name>/<agent>` of its agent. |
| `POST /records/<name>/<agent>` | `Stop`, `SessionEnd`, and `PreCompact`, async | the record of the session, as a form. The session type Claude Code record of the core. With the ready mark of automatic capture, see below. |
| `POST /hooks/where` | each hook of the plugin, first | `{"project", "machine"}`. 200 `{"name", "agent"}`: the agent whose project is the folder or contains it, the longest first. 404: no agent; the folder goes on the waiting list, or it is ignored (`"ignored": true`). |
| `GET /hooks/waiting` | the Agents tab, every 2 seconds | `{"waiting": [...]}`: the folders with no agent, for the whole server. The `list` of step 2 in `client.json`. |
| `POST /hooks/ignore` | Ignore on the Agents tab | `{"project"}`: the folder leaves the list, and the plugin stays quiet there. 403 from a page of another site. |

With the switch Read of the agent off (the card on the Agents tab), each hook gets `{}`, the status line an empty text, and the copy hook `{"copy": "off"}`: the session starts with no handbook and no error, and the server logs nothing. The door still starts, with no instructions and no tools, so Claude does not try the handbook. With the switch Write off, `/records` answers 403 and keeps nothing; the send hooks are async and print nothing.

The addresses `/hooks`, `/records`, and `/mcp` do not change: a project that an earlier `gcontext connect` set up keeps working.

## Start a handbook

Start a handbook of the viewer makes a handbook for this client (`"start": true` in [client.json](client.json)). `start` of [server.ts](server.ts) gives the Start box of the Agents tab its prompt, [prompts/start.md](prompts/start.md), with every blank filled: the name, the server, the IDs to avoid, the save command (`PUT /rules/<name>` from a here-document, with `if-match: none` and the agent ID of the connect command in `?agent`), the read command for a later change (`GET /rules/<name>`, the version and the text with jq), the install line of step 1 of client.json, and the connect command. The connect command registers the agent that Connect of the waiting list proposes: the machine (`hostname -s`) and the folder name, cut to the name rules, with the project folder of `pwd -P`, `client` `claude-code`, and `does` `both`; jq builds the body. `start` also says whether the plugin asked from a folder with no agent since the handbook was made; the waiting list is shared across handbooks.

While the handbook has rules and no content yet (no accepted capture and no direct change), the start hook gets [prompts/kickoff-at-start.md](prompts/kickoff-at-start.md) with the name and the rules, in place of the index: the kickoff session. After the first content, the index comes back.

## The ready marks

This client declares `ready` in `client.json`, so the card of its agent has the switch **Capture and accept by itself** (Automatic capture) ([conventions](../../manual/advanced/conventions.md#the-ready-mark)). The record send adds `?ready=<reason>`:

| Reason | When | The row says |
| --- | --- | --- |
| `ended` | `SessionEnd`: the conversation ends, also after `/clear` | automatic, the conversation ended |
| `compacted` | `PreCompact`: Claude Code compacts the conversation | automatic, after compaction |
| `count` | `Stop`: the record has 100 main messages more than at the last mark of the session (`READY_COUNT` of `cli.ts`). A main message is a user or an assistant message of the conversation: each tool call and each tool result is one, a compaction summary is not | automatic, after 100 new messages |

- The count of the last mark of a session is in `<TMPDIR>/gcontext-ready/<session>.count` on the machine of the agent.
- A lost end mark: Claude Code gives `SessionEnd` a short time, and the send waits 2 seconds. So the hook first writes `<TMPDIR>/gcontext-ready/<session>.end`, and empties it when the send passes. The next send of the same agent (the next answer, compaction, or end, for example the first answer of the next conversation) sends the record of each such file again with `ready=ended`.
- The hooks stay one line of `sh` each, with `curl` and `jq`. Without the switch on, the server keeps no mark.

## The handbook copy

This client declares `copy` in `client.json`, so the card of each agent has the switch **Copy in the project folder** ([server.md](../../manual/advanced/server.md#the-handbook-copy)). The agent file keeps it as `"copy": true`.

The hook `COPY` of `cli.ts` runs for every agent, in a group of its own, async, at `SessionStart` and `Stop`, with the plugin and with `connect`. It calls `POST /hooks/<name>/<agent>?copy=<version>`, with the version of the copy or nothing. The answer, always 200 for any agent of this client:

| Answer | When | The hook |
| --- | --- | --- |
| `{"copy": "off"}` | the switch is off | does nothing |
| `{"copy": "same", "version"}` | the version is the version of the copy | does nothing |
| `{"copy": "files", "version", "files": [{"path", "text"}]}` | else | writes the copy |

- The version is a hash of the paths, the sizes, and the change times of the files that the door shows, and of the exclude paths (the tool `handbookVersion`). An unchanged handbook is not read.
- When the switch is on, the start text adds `prompts/copy-at-start.md`: the copy is for the person, and the agent uses the gcontext tools.
- The hook writes the copy in `.gcontext-handbook.new/`, then swaps: the copy to `.gcontext-handbook.old/`, the new one into `gcontext-handbook/`. The version is `gcontext-handbook/.version`, and the list of paths `gcontext-handbook/.files`: they move with the files, so they always describe the copy.
- The lock is the folder `.gcontext-handbook.lock/`. A second hook ends at once. A lock older than 10 minutes is stale, and the hook takes it.
- A path that is empty, starts with `/` or `.`, has a hidden part, `..`, a backslash, or a line end refuses the whole update. A root `CHANGES.md` of the handbook is left out: the copy has its own.
- No file is removed. The `.new` and `.old` folders of an earlier update move to `<TMPDIR>/gcontext-handbook-trash/`, and the system clears its temporary folder. The answer of the server goes to one fixed file, `<TMPDIR>/gcontext-handbook-<project key>.json`. The only removal is `rmdir` of the empty lock folder.
- With the plugin, the copy goes in the folder of Claude Code (`pwd -P` of `CLAUDE_PROJECT_DIR`). With `connect`, in the project folder of `connect`.
- `npm run e2e:copy` is the proof.

## Files

- [plugin/](plugin/): the plugin `gcontext`: `.claude-plugin/plugin.json`, `hooks/hooks.json`, and `.mcp.json`.
- [client.json](client.json): the card, the calls, the Test texts, the steps of the plugin (step 2 has `list` and `ignore`), and the declared fields: the prefix `/hooks`, `registerDefault`, `sessionType` `claude-code-record`, `ready`, `copy`, and the command `connect`.
- [prompts/](prompts/): the start text, `index-at-start.md`, the lines of the handbook copy, `copy-at-start.md`, the prompt of the Start box, `start.md`, and the kickoff text, `kickoff-at-start.md`.
- [server.ts](server.ts): the hooks under `/hooks`, and the addresses of the plugin: where, waiting, and ignore. The core runs the load of the Claude Code reader for it (the tool `claudeCodeLoad`).
- [waiting.ts](waiting.ts): the waiting list and the ignore list, in one file of the server (the tool `file`).
- [cli.ts](cli.ts): `gcontext connect`, its part of `gcontext load <name> --off`, and `pluginHooks`, the hooks of the plugin.
- [write-hooks.ts](write-hooks.ts): `npm run plugin:hooks` writes `plugin/hooks/hooks.json` again from `pluginHooks`.
- [prompts/index-at-start.md](prompts/index-at-start.md): the start text of the load preset `index-at-start`, with the blanks `{{name}}` and `{{snippets}}`.
- The proofs: `npm run e2e:plugin` ([tests/e2e/plugin.ts](../../tests/e2e/plugin.ts): the hooks, the where call, the waiting list, Connect, Ignore, and the door by project), `npm run e2e:server` ([tests/e2e/server-slice.ts](../../tests/e2e/server-slice.ts)) and `npm run e2e:connection` ([tests/e2e/connection.ts](../../tests/e2e/connection.ts), checks 26 and 27: the answers of the calls of gtasks are the same as before the move to this folder).

See [manual/advanced/server.md](../../manual/advanced/server.md) for the setup of the server, and [Write a client](../../manual/advanced/conventions.md#write-a-client) for what each file and field does.
