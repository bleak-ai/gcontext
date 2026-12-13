# Agents

gcontext works with an agent through three parts.

| Part | What it does | Claude Code | Codex | pi | Any other process |
| --- | --- | --- | --- | --- | --- |
| Reader | Reads the session records of the agent where the agent saves them. | `claude-code` | planned | planned | `package` |
| Model runner | Answers the model calls of gcontext. It does not have to be the same agent. | `claude` | planned (`codex exec`) | not checked yet | |
| Load | Lets the agent read the handbook at the start of a session. | the start hook and the guard | block in `AGENTS.md` | block in `AGENTS.md` | your own |

Today the model runner is always `claude`, so you need a Claude Code login, also when another agent does the work.

The local chat setup supports native session ends for Claude Code and Codex on macOS. The following sections cover earlier local installations and other connections.

## Claude Code

`gcontext init`, in the folder of the project, sets this up:

- The `claude-code` reader reads the transcripts that Claude Code saves for the project, in `~/.claude/projects/<project folder>/`. One conversation is one session for as long as it lasts: no time cuts it. Each capture takes the messages after the last capture.
- The project hooks of `gcontext load <name> --on`, in `.claude/settings.local.json`. Init writes no block into `CLAUDE.md`.
  - The start hook gives the agent the root `index.md` of the handbook and the rules of use: read the guide of a folder first, do not write the handbook, and gcontext changes it after the session. It comes back on resume, on clear, and after a compaction.
  - The guard asks the user before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook. While the handbook is new, it lets the writes of the setup through.
  - The capture hooks, `SessionEnd` and `PreCompact`, start a capture in the background, in a handbook with the key `rules` or `review` in `settings.json` (each new one).
  - The read status records successful native Read results. `gcontext load --show` prints them, and `--status-line` shows them under This turn and Earlier.

See [Read status](read-status.md) for the commands to check, switch off, and switch on the hooks. A project that an earlier init set up keeps its `CLAUDE.md` block. Run `gcontext load <name> --on` to add the hooks. `--on` and `--check` then say that the block is no longer needed, and you can delete it.

For a handbook on a server, `gcontext connect` sets up the project in place of `init`: the hooks call the server with `curl`, the agent opens the handbook with the tools of the MCP server `gcontext`, and the reader of the agent reads the records that the hooks send. The reader then belongs to the agent file on the server, not to `settings.json`. See [A handbook on a server](server.md).

## Codex and pi

Codex saves its sessions in `~/.codex/sessions/`, and pi in `~/.pi/agent/sessions/`. Readers for them are the next work. Until then:

- The `AGENTS.md` block already lets Codex and pi read the handbook, if the project has an `AGENTS.md` before `gcontext init`. Codex gets no guard: the block says how to read the handbook only.
- To write their sessions into the handbook, convert them into session packages (below).

## Any other process: text

When the handbook is on a server, any agent can send the text of a session with one HTTP call, after it registers: `POST /text/<name>/<agent>`. The text shows as a new session, ready to capture. See [conventions.md](conventions.md).

## Any other process: the session package

A session package is one JSON file for one session. Any agent, script, or workflow can write it into the inbox folder of a handbook. The `package` reader lists the packages and captures them like any other session.

When the handbook is on a server, send each package to the package address of the server: `PUT /packages/<name>/<session>`. See [server.md](server.md#the-package-address).

```json
{
  "schema": 1,
  "handbook": "my-handbook",
  "session": "run-2026-10-31-001",
  "agent": { "name": "my-agent" },
  "sentAt": "2026-10-31T10:30:00Z",
  "title": "Import of the October invoices",
  "ended": true,
  "parts": [
    { "origin": "user", "text": "Import the October invoices.", "at": "2026-10-31T10:00:00Z" },
    { "origin": "agent", "text": "The supplier changed its CSV columns; I mapped the new ones.", "at": "2026-10-31T10:20:00Z" }
  ]
}
```

- Required: `schema` (`1`), `handbook` (the handbook name), `session` (a stable ID, equal to the file name without `.json`), `agent.name`, `sentAt`, and `parts`. Each part has non-empty `text` and an `origin`. It can have a free `kind` word and an `at` time.
- Optional: `title`, `startedAt`, `endedAt`, `ended`, `quietMinutes` (default 30).
- A session is finished when `ended` is `true`, or when its newest part is quiet for `quietMinutes`. While it is open, a new send replaces the file.
- After a capture, the package must not change. Send later work as a new session with a new ID.
- Write the file under a temporary name, then rename it to `<session>.json`, so that gcontext never reads half a file. `src/readers/package/write.ts` does this for Node code.
