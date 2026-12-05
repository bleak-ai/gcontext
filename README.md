# gcontext

gcontext shows how well your coding agents find and use the context of a project (your CLAUDE.md, AGENTS.md, docs and handbook), what fails, how to fix it in a few clicks, and later whether the fix held.

It comes in two editions ([editions](docs/product/editions.md)):

- **Basic** plugs into the context you already have. It changes nothing on its own.
- **Handbook** does the same, and also keeps what each session learns in a `handbook/` folder of your repo.

macOS only for now.

## Requirements

- macOS, Node 22 or later, and [uv](https://docs.astral.sh/uv/).
- A signed-in [Claude Code](https://claude.com/claude-code). The handbook edition also works with a signed-in [Codex CLI](https://github.com/openai/codex).

## Set up

Install it once:

```sh
npm install -g @bleak-ai/gcontext
```

Then open your project in Claude Code and paste one sentence.

For **basic** gcontext:

```text
Set up basic gcontext for this project: run gcontext setup --basic and tell me what it says.
```

For **handbook** gcontext:

```text
Set up gcontext in this repo using https://gcontext.ai/setup
```

Setup turns on the check after each session, adds the health hint to your status line (or tells you the one line to add when you already have a status line), and adds the `/gcontext` command.

## Every day

Work as usual. Your status line shows the health of the context of the project:

```text
context 67 · 5 problems · early, 4 sessions · view and fix
```

The score goes from 0 to 100. "early, 4 sessions" means the score comes from few sessions and can still move a lot. Click **view and fix**, or type `/gcontext`, to open the project screen. It shows what your agent has to learn again and again in this project, where the context did not help, and if a fix made it better. Opening it makes no model call. It has seven tabs:

- **Intents**: the things the agent had to learn again and again, each with the number of sessions where it came back.
- **Problems**: each place where the context did not help, with the evidence and a fix. **Write the fix** writes it, **Ask an agent for a fix** lets an agent write it in a copy of the project and shows you the change first, and **Dismiss** hides it.
- **Tests**: questions that a fresh agent answers from your context files, with the file we expect.
- **Versions**: saved copies of your context files. Compare two, or use one again.
- **Map**: each context file, by how many links the agent follows from the files loaded at the start.
- **Sessions**: your sessions and the sessions of your agents, by day.
- **Score**: the score, how many sessions it comes from, and its three parts.

The handbook edition adds the tabs **Handbook** (what your sessions added to it, with undo), **Rules**, **Review** (the sessions that wait for you) and **Agents** to the top bar.

Three buttons make model calls, and each one says its cost beside it: **Check again** reads the new sessions, **Ask an agent for a fix** runs one agent, and the buttons that run tests make one call for each test. The check after each session makes model calls too: it finds what each session needed and which rules the agent obeyed or broke.

## Remove gcontext

```sh
gcontext uninstall
```

This removes what the handbook setup installed: the hooks, the `/gcontext` command and the Mac helper. Your context files and the `handbook/` folder stay in your repo.

Basic setup adds three things, which you remove by hand: the two `gcontext.js 'local-event'` hooks and the `line.mjs` status line in `~/.claude/settings.json`, and `~/.claude/commands/gcontext.md`.

## Read more

- [The two editions](docs/product/editions.md) and [the workflow](docs/product/workflow.md).
- [How it works](manual/how-it-works.md), [Cost and privacy](manual/cost-and-privacy.md), [Limits](manual/limits.md).

[License](LICENSE)
