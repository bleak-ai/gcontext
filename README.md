# gcontext

gcontext shows how well your coding agents find and use the context of a project (your CLAUDE.md, AGENTS.md, docs and handbook), what fails, how to fix it in a few clicks, and later whether the fix held.

It comes in two editions ([editions](handbook/product/editions.md)):

- **Basic** plugs into the context you already have. It changes nothing on its own.
- **Handbook** does the same, and also keeps what each session learns in a `handbook/` folder of your repo.

Runs on macOS, Linux and Windows. On Windows the handbook edition is proven with Claude Code; Codex there is not tested yet.

## Requirements

- macOS, Linux or Windows, Node 22.13 or later, and [uv](https://docs.astral.sh/uv/).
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

The score goes from 0 to 100. "early, 4 sessions" means the score comes from few sessions and can still move a lot. Click **view and fix** to open the project screen, or type `/gcontext` in Claude Code or `$gcontext` in Codex. Opening it makes no model call. The sidebar of each page leads to the parts of the project:

- **Home**: the score, what needs you, the check of your sessions, the problems that cost the most, and what happened lately.
- **Relearning**: the things the agent had to learn again and again, each with the number of sessions where it came back.
- **Problems**: a table of the problems, by what they cost. Open a problem to see what happened, apply or edit its fix, or choose **Not a problem**. After you apply a fix, its points stay pending until a later checked session uses the change and confirms it worked.
- **Tests**: questions that a fresh agent answers from your context files, with the file we expect.
- **Versions**: saved copies of your context files. Compare two, or use one again.
- **Map**: each context file, by how many links the agent follows from the files loaded at the start. It opens from Tests and Versions.
- **Sessions**: your sessions and the sessions of your agents, by day. It opens from the page of a session.
- **Review**, **Rules** and **Agents**: the sessions waiting for a decision, the capture rules in `handbook/rules.md`, and the agents connected to the handbook.

In the handbook edition, open a **Handbook change** in the Activity of **Home**. You can see the lines a finished session added or removed, the source quote, and why gcontext saved them. If the edit is wrong, use **Undo this change** or run `gcontext undo` for the latest change. A linked problem opens its evidence and suggested fix. For an older session, choose its title under **Files** > **Changes**.

The check after each session makes model calls. You can turn it off on **Home** and use **Check now** when you want to run it yourself. See [Cost and privacy](manual/cost-and-privacy.md) for what gets sent and how many calls to expect.

## Remove gcontext

```sh
gcontext uninstall
```

This removes what the handbook setup installed: the hooks, the `/gcontext` command and the helper. Your context files and the `handbook/` folder stay in your repo.

Basic setup adds three things, which you remove by hand: the two `gcontext.js 'local-event'` hooks and the `line.mjs` status line in `~/.claude/settings.json`, and `~/.claude/commands/gcontext.md`.

## Read more

- [The two editions](handbook/product/editions.md) and [the workflow](handbook/product/workflow.md).
- [How it works](manual/how-it-works.md), [Cost and privacy](manual/cost-and-privacy.md), [Limits](manual/limits.md).

[License](LICENSE)
