# gcontext

gcontext keeps what each Claude Code or Codex session learns in a `handbook/` folder of your repo.

macOS only for now. Linux is planned.

## Requirements

- macOS.
- Node 22 or later.
- [uv](https://docs.astral.sh/uv/).
- A signed-in [Claude Code](https://claude.com/claude-code) or Codex CLI.
- A small embedding model. uv downloads it on first use.

## Set up

```sh
npm install -g @bleak-ai/gcontext
```

In Claude Code or Codex, open the repo and paste this sentence:

```text
Set up gcontext in this repo using https://gcontext.ai/setup
```

The viewer opens each project on its Dashboard: a score of how well the agent finds what it needs, and the changes that help it. The Dashboard needs two companion tools, context-health and show-context. When they are not on your Mac, the Dashboard says so and gives one sentence for your agent, with a button to copy it. The agent installs them, and the numbers show without a restart.

## Every day

Work as usual. When a session ends, the helper captures what `handbook/rules.md` says to keep. It writes the result directly into `handbook/`. It does not stage or commit anything.

`git status` lists the changed handbook files. `git diff -- handbook/` shows the text. Commit the handbook change with the code that it explains, or run `gcontext undo` to take the latest capture back.

The next session starts with `handbook/index.md` and a numbered list of new captures. Open the viewer with `/gcontext` in Claude Code or `$gcontext` in Codex.

Run `gcontext off` to stop gcontext for this project in Claude Code and Codex. Run `gcontext on` to start it again.

[Every day](manual/every-day.md) gives a full example.

## Remove gcontext

```sh
gcontext uninstall
```

This stops and removes the Mac helper. It restores the Claude Code and Codex hook settings, removes the gcontext commands and skill, and moves gcontext-owned data into its recoverable `.removed/` folder. The `handbook/` folder stays in your repo.

## Read more

- [How it works](manual/how-it-works.md) names the four parts and the two tools around them.
- [Every day](manual/every-day.md) shows capture, Git, and Undo step by step.
- [Configuration](manual/configuration.md) explains the current rules and project controls.
- [Cost and privacy](manual/cost-and-privacy.md) explains model calls and what they read.
- [Limits](manual/limits.md) lists the current limits.
- [Words](manual/words.md) defines the main names.

[License](LICENSE)
