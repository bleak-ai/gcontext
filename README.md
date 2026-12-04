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

The score goes from 0 to 100. "early, 4 sessions" means the score comes from few sessions and can still move a lot. Click **view and fix**, or type `/gcontext`, to open the project screen. A short header says the whole state: one sentence on how the context does, the score and its change, the questions found now and before your fixes, the sessions checked and the tokens the checks used, and the one next step. **Check new sessions** reads the sessions that ended since the last check.

Under it, one section at a time. Each section is a list on the left and the chosen item on the right; the arrow keys move through the list, and the page keeps your place when you open a session and come back.

- **To fix**: each problem, worst first and numbered. The chosen one shows the route an agent takes to its files from the start files (or that no link reaches them), the evidence from your sessions, and a fix. **Apply fix** shows the change, then writes it, and the next problem opens. **Copy prompt for my agent** lets your agent do it instead. **Not a problem** hides it.
- **Watching**: each fix you applied, with "held in 3 sessions" or "came back in session X", and what it did to the questions.
- **Working**: rules your agents obey. Keep them as they are.
- **Questions**: questions an agent must be able to answer from your context files, with a few words or a file as the answer. Your sessions suggest them: each file an agent had to search for. **Delete question** removes one with its results. **Run** answers them with a model on the map from before your fixes and on the current files, so you see "4 of 8 found, against 3 of 8 before your fixes".
- **Map**: each context file, by how many links an agent follows from the files loaded at the start, with a numbered pin on the files of each problem, and a switch to the map from before your fixes.

The handbook edition adds the tabs **Handbook** (what your sessions added to it, with undo) and **Rules** to the top bar.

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
