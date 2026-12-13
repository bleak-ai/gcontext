# gcontext

gcontext gives a coding agent a handbook: a folder of Markdown files with the knowledge and the know-how of a project. When a session of the agent is finished, gcontext proposes what that session adds to the handbook. A new handbook on one machine accepts the proposal by itself, and `gcontext undo` takes it back. Else a person accepts or rejects each proposal, or the server accepts it by itself. The agent reads the handbook at the start of each session.

These are the rules for anyone who works on this repo, a person or a coding agent.

## The handbook of this repo

[handbook/](handbook/index.md) is the handbook of gcontext. It holds what is true now and the reasons. Start at [handbook/index.md](handbook/index.md): its table says what to read for each task. Read only what your task needs. The vision is [handbook/product/vision.md](handbook/product/vision.md). Where another document says something else, the vision holds.

[manual/](manual/how-it-works.md) holds the pages for users. The README links them.

## Rules

- A model call costs money. Make one when it is useful, and be mindful in tests: an automated test uses the fake model unless it must prove a real call. When the owner tries a feature by hand, it runs on the real model, never on a mock or a fake answer. A model call is `claude -p`, a Jev call, a capture, a Preanalyse, Ask, and a Claude build of the fact index. Which command makes one: [handbook/development/checks/model-calls.md](handbook/development/checks/model-calls.md).
- During development, never write in `~/.gcontext`, in your handbooks, or in a project repository. Set `GCONTEXT_DATA_DIR` to a temporary folder.
- Do not write unit tests. The proof of a change is the E2E test and the type check (`npm run check`, 0 errors). Which proof: [handbook/development/checks/](handbook/development/checks/index.md).
- Before you change a prompt, a template, a rules file, or a handbook, read [handbook/development/text-changes/](handbook/development/text-changes/index.md).
- Prompt texts live in their own `.md` files next to the code that uses them, with `{{...}}` blanks. No prompt text in a `.ts` file.
- Use `uv run` for Python. No pip, and no direct Python command.
- Use short sentences, plain words, and active voice. No en dashes, no em dashes. Use the words of [handbook/product/words/](handbook/product/words/index.md) in text that a user sees. Do not use `and` in file or folder names.
- Keep secrets in env files outside the repo.

## Keep the handbook true

- The change that makes a line of `handbook/` untrue changes that line in the same commit.
- A fact goes to the file where its reader already is. Search before you add. Where it goes: [handbook/rules.md](handbook/rules.md).
- A decision goes to the file of its subject in `handbook/`, with its reason.

## Rules of one person

A file `CLAUDE.local.md` or `AGENTS.local.md`, ignored by git, can add the rules of one person.
