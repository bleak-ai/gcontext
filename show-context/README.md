# show-context

**See what fills your Claude Code context window, and where each answer came from.**

```text
npx show-context
```

Run it inside a Claude Code session as `! npx show-context` to explore the conversation and its recorded reads. With the plugin installed, `/show-context` takes you straight to the latest answer and the sources read for it.

<p align="center">
  <img src="docs/demo.webp" alt="show-context: select an answer, trace it to its source, see every read and its token size" width="400">
</p>

## Why

I asked Claude Code a simple question about the Express codebase. Before it read a single line of code, the session already held **33,003 tokens**: 12k of tool definitions, 7.8k of skill descriptions, 6.4k of MCP instructions. The file reads that answered the question? **1,873 tokens.**

You can't see any of that from the chat. show-context makes it visible, so you know what to trim and which answers to trust.

## What you get

**View reads** beside an answer opens the sources recorded for that turn, including small reads. This works locally, including in a saved report. Choose **Whole session** to return to the conversation.

**Where did this come from?** On the live page, select a passage to ask Claude which earlier sources support it. Numbered links open the matching lines. You can also select a tool call to ask why Claude made it. Asking uses Claude tokens. If a request fails, you can retry with the same selection.

![Where did this come from: an answer linked to the exact lines in server.js, todos.js and storage.js](docs/screenshot-ask.png)

**Show context** displays what loaded at startup, then the session's reads in order. **Latest model input** shows the input size Claude last reported, including after compaction (when Claude shortens the conversation). Use **Largest first** to find sources that took up the most tokens across repeated reads. The count shows how many entries pass the size filter, and **Show all** reveals the rest.

Keep a live report open while you work. When another answer finishes, choose **New answer available** to load it.

![Show context mode: start load parts and session reads](docs/screenshot.png)

## Install

As a Claude Code plugin (Claude Code 2.1.287 or later, Node.js 22 or later):

```text
/plugin install show-context --marketplace bernatsampera/show-context
```

The line is off by default. Turn it on to show a summary after each answer:

```text
Read 4 sources, ~8.2k tokens · view in /show-context
```

Run `/show-context` to inspect the latest answer. Use `/show-context line on`, `/show-context line off`, or `/show-context line file` to choose how the summary is handled. Claude Code 2.1.275 to 2.1.286 installs the plugin but does not run it. The VS Code extension needs Claude Code 2.1.299 or later.

Or install the command:

```text
npm install -g show-context
```

Or run it without installing: `npx show-context`. Requires Node.js 22 or later. No dependencies.

## Use

Inside Claude Code:

```text
! show-context
```

From a terminal, pick a session by ID or prefix:

```text
show-context <session-id-or-prefix>
```

| Option | What it does |
| --- | --- |
| `--no-open` | Print the live URL, don't open the browser |
| `--static` | Write a static page, no local server |
| `--latest` | Open at the latest completed answer |
| `--help` | Show all options and environment variables |

Environment variables: `SHOW_CONTEXT_OUT` (output file, default `~/.cache/show-context/show-context.html`), `SHOW_CONTEXT_PROJECTS` (Claude projects folder), `SHOW_CONTEXT_PORT`, `SHOW_CONTEXT_IDLE_MS` (server idle timeout, default 30 minutes), `SHOW_CONTEXT_CLAUDE_BIN` (Claude Code binary).

A tool that opens a live report can add a `read` query parameter to its URL. Set the value with `URL.searchParams.set('read', JSON.stringify(target))`. The target has the absolute file `path` and the recorded `toolUseId`. Include the result record's `recordId` and timestamp `at` when available. For a subagent read, include the `agentId` from its saved transcript filename, without `agent-` or `.jsonl`.

The report opens at the message that called the matching tool and expands the selected file. If several files share the same shell output, the report highlights the file and shows the combined output. If the read is missing or ambiguous, the conversation opens with a short notice. **Whole session** returns to the parent conversation from a subagent read.

## Examples

Ask Claude to read one file. The line shows how many sources it read and its estimated input growth:

```text
Read 1 source, ~5.1k tokens · view in /show-context
```

Ask Claude to inspect several files. Run `/show-context` after the answer and open a source to inspect what Claude read.

The summary has three modes:

- `/show-context line off` is the default. It does no summary work after answers.
- `/show-context line on` shows the line after the next answer.
- `/show-context line file` writes the summary to `~/.cache/show-context/line/<session id>.txt` without showing a line. The file holds the same one-line text.

A custom statusline receives the session ID as `session_id` in its JSON input. After reading that value into a shell variable, it can show the saved summary with:

```bash
cat ~/.cache/show-context/line/$session_id.txt 2>/dev/null
```

![Claude Code status line from the show-context plugin](docs/screenshot-line.png)

## Privacy and how it works

- It reads one local session transcript and never changes it.
- The plugin reads the current session transcript on this machine.
- In `line on` and `line file` modes, the plugin starts `node` with the bundled CLI after each answer. In the default `line off` mode, it does no work after answers. When you run `/show-context`, it starts a local server on `127.0.0.1`.
- The plugin stores only the line mode setting.
- The plugin sends nothing. Only *Where did this come from?* calls Claude.
- The page is a single self-contained HTML file. The optional server binds to `127.0.0.1` only, and every route needs a random 32-byte token.
- Token counts come from the real input token use of each model call. When several items enter one call together, the increase is split by their character count.
- Sizes with `~` are estimates from input growth.
- Reads are files, shell reads and searches, MCP reads, skills and web results. Writes, edits and commands that run things are not reads.
- Subagent, Grep, Glob and `@` mention sources are not measured. The line shows `4+` when it counted other sources, or `Sources not counted` when it did not count a source.
- **Only asking Claude uses its API.** The local Claude Code CLI receives the question and source material available at the selected point in the conversation. It runs with tools disabled and the request uses tokens. The original session stays untouched.

## Limits

- It depends on the Claude Code transcript format, which can change.
- Subagent reads are not shown yet.
- Asking requires a Claude Code CLI that supports `--safe-mode`. This keeps project instructions and plugins loaded after the selected answer out of the request.

The plugin is tested on macOS in the terminal. The npm package proof of gcontext runs `gcontext show` on macOS, Linux and Windows in CI. The plugin itself is not tested on real Linux or Windows, or in VS Code. On Linux and Windows the command uses the system browser command, tested with simulated commands only. If no browser opens, it prints the URL.

## Support

Report problems in [GitHub issues](https://github.com/bernatsampera/show-context/issues).

## Contributing

Issues and PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [good first issues](https://github.com/bernatsampera/show-context/labels/good%20first%20issue).

## License

MIT
