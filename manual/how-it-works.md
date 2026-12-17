# How it works

gcontext has four parts.

```text
session finishes -> capture -> handbook files
                        |
                       undo
```

## 1. The handbook

The handbook is the `handbook/` folder in your repo. It contains plain Markdown files. Each file and folder has a clear purpose. `handbook/index.md` is the start page and links to the other pages.

## 2. The rules

`handbook/rules.md` controls what a session can add. A Keep line describes information worth saving. A Drop line describes information to leave out.

## 3. The capture

After a session finishes, the helper reads it in the background. A session finishes when its end hook runs. A local Claude Code session also finishes after its file stays unchanged for 30 minutes, unless its live process is busy. The helper uses your own signed-in Claude Code or Codex to choose what matters and write it into the right handbook file.

## 4. Undo

Run `gcontext undo` to take back the latest capture. You can also choose Undo in the viewer. Undo stops if a later edit changed the same file.

## The two tools around the parts

The helper starts with a session, runs captures in the background, and stops when it has nothing to do. The viewer shows the project screen, and the handbook, sessions, changes, and Undo. Open it with `/gcontext` in Claude Code or `$gcontext` in Codex.

## The project screen

After a session finishes, a check reads it with a model: what the session needed, and which rules the agent obeyed or broke. The project screen shows the result. It lists the intents of the project (what the agent has to learn again and again), the problems (where your context files did not help, each with a fix), the tests, the saved versions of your context files, a map of the files, the sessions, and the score. Opening it makes no model call.

See [Every day](every-day.md) for the Git workflow.
