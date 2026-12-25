# gcontext

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-bleak-ai-gcontext-0b786f1f/badge.svg)](https://www.tensorblock.co/mcp/servers/github-bleak-ai-gcontext-0b786f1f)

**Stop telling your coding agent the same thing twice.**

gcontext checks each session of Claude Code or Codex in your repo. It finds where the agent ignored your notes (CLAUDE.md, AGENTS.md, docs), and where you had to explain something again. Each problem comes with a fix you apply in one click.

With the handbook, gcontext also keeps what each session learned in a `handbook/` folder of your repo, so the next session starts with it.

![The Home page of gcontext: the score, what needs you, and what happened lately](https://raw.githubusercontent.com/bleak-ai/gcontext/main/.github/assets/home.png)

## Start

You need macOS, Linux or Windows, Node 22.13 or later, [uv](https://docs.astral.sh/uv/), and a signed-in [Claude Code](https://claude.com/claude-code). The handbook also works with a signed-in [Codex CLI](https://github.com/openai/codex).

```sh
npm install -g @bleak-ai/gcontext
```

Open your project in Claude Code and paste:

```text
Set up gcontext in this repo using https://gcontext.ai/setup
```

Want only the check, with no handbook? Paste this instead:

```text
Set up basic gcontext for this project: run gcontext setup --basic and tell me what it says.
```

## Use it

Work as usual. Your status line shows how your notes are doing:

```text
context 67 · 5 problems · early, 4 sessions · view and fix
```

Click **view and fix**, or type `/gcontext`, to open the project page. There you see each problem, apply its fix, and read every handbook change. If a change is wrong, click **Undo** or run `gcontext undo`. You choose what gets kept with the rules in `handbook/rules.md`.

The check makes a few model calls with your signed-in agent. You can turn it off on **Home**. See [Cost and privacy](manual/cost-and-privacy.md).

## Remove it

```sh
gcontext uninstall
```

Your notes and the `handbook/` folder stay in your repo. After a basic setup, remove by hand the two `gcontext.js 'local-event'` hooks and the `line.mjs` status line in `~/.claude/settings.json`, and `~/.claude/commands/gcontext.md`.

## Read more

[How it works](manual/how-it-works.md) · [The two editions](handbook/product/editions.md) · [Cost and privacy](manual/cost-and-privacy.md) · [Limits](manual/limits.md) · [License](LICENSE)
