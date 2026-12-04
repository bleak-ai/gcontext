# gcontext

gcontext shows how well your coding agents find and use the context of a project (your CLAUDE.md, AGENTS.md, docs and handbook), what fails, how to fix it in a few clicks, and later whether the fix held.

It comes in two editions ([editions](docs/product/editions.md)):

- **Basic** plugs into the context you already have. It changes nothing on its own.
- **Handbook** does the same, and also keeps what each session learns in a `handbook/` folder of your repo.

macOS only for now.

## Requirements

- macOS, Node 24 or later, and [uv](https://docs.astral.sh/uv/).
- A signed-in [Claude Code](https://claude.com/claude-code).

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
context 67 · 5 to fix · early, 4 sessions · view and fix
```

The score goes from 0 to 100. "early, 4 sessions" means the score comes from few sessions and can still move a lot. Click **view and fix**, or type `/gcontext`, to open the project screen. It reads from top to bottom:

- **The score**, how many sessions it comes from, the tokens the checks used, and a **Check new sessions** button.
- **Failing**: each problem in one sentence, the evidence from your sessions (open any session to see what the agent read and did), and a fix. **Apply fix** shows the change, then writes it. **Copy prompt for my agent** lets your agent do it instead. **Not a problem** hides it.
- **Working**: rules your agents obey. Keep them as they are.
- **Fixed, watching**: each fix you applied, with "held in 3 sessions" or "came back in session X".
- Folded at the end: **Questions** (questions a good context must answer, to test a change before new sessions arrive) and **Details**.

The handbook edition adds one folded section, **Your handbook**: what your sessions added to it, with undo, and its rules.

The check after each session makes model calls: it finds what each session needed and which rules the agent obeyed or broke. The project screen shows how many tokens the checks used. You can turn the check off on the project screen.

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
