# Configuration

The current setup keeps the project controls in the repo.

## Rules

Edit `handbook/rules.md` to control future captures.

- Keep lines describe decisions, facts, and instructions worth saving.
- Drop lines describe temporary, private, or unrelated information to leave out.
- Writing lines describe how to organize and write new text.

A Drop line wins when the same information matches Keep and Drop. The next capture reads the saved rules.

## Settings

Run `gcontext off` in the project to stop gcontext in Claude Code and Codex. The handbook and saved state stay. Run `gcontext on` to start it again. Sessions from the off period are not captured.

Run `gcontext doctor` to check the helper, hooks, rules, and saved state.

Open the viewer with `/gcontext` in Claude Code or `$gcontext` in Codex. Use it to read the handbook, inspect sessions, and use Undo.
