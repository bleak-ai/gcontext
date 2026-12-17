# The folders of the repo

| Folder | What it holds | Start at |
| --- | --- | --- |
| `bin/` | The entry of the command | `bin/gcontext.js`, `bin/gcontext-load.js` (the local hooks) |
| `src/cli/` | The command `gcontext`: init, doctor, load, capture, build, viewer, serve, and the commands of the clients | `src/cli/gcontext.ts` |
| `src/local/` | The local setup, session events, finished-session trigger, capture helper (started on demand), and project registration | `src/local/events.ts`, `src/local/finished.ts`, `src/local/worker-start.ts` |
| `src/readers/` | Reads session records: `claude-code` and `package` | `src/readers/contract.ts`, `src/readers/index.ts` |
| `src/readers/claude-code/load/` | The local hooks: start text, guard, read status | `index.md` in the folder |
| `src/models/` | The model runners (`claude`, `anthropic`, `openrouter`, `replay`, `stub`), and Jev | `runner.ts`, `jev.ts` |
| `viewer/` | The web app: `src/` (pages), `server/` (actions and texts) | `viewer/index.md` |
| `clients/` | One folder for each client: `client.json`, `README.md`, and optional `server.ts`, `cli.ts`, `prompts/`. The core checks no client by its name | `clients/index.ts` |
| `.claude-plugin/` | The marketplace file of the Claude Code plugin | `marketplace.json` |
| `skills/gcontext-seed/` | The skill that fills a new handbook | `SKILL.md` |
| `templates/` | The starter rules, root guide, folders, and presets of a new handbook | `templates/rules.md`, `templates/handbook/`, `templates/presets/` |
| `tests/e2e/` | One proof for each part, its fixtures, its `artifacts/` | [checks](../checks/index.md) |
| `handbook/` | This handbook: how gcontext is built and why. Public | `handbook/index.md` |
| `manual/` | The current user pages that the README links. Public | `manual/how-it-works.md` |
| `handbook/legacy/` | Server and older flow pages kept for contributors. Internal | `handbook/legacy/index.md` |
| `work/` | Private notes of one machine, ignored by git | not in git |
| `dev/` | Private: the archive (decisions, trials, mockups, the vision session). Not in this repo: it is in the private sibling repo `gcontext-framework` | not here |
| `tests/bench/` | Private: the benches, on real sessions. Not in this repo: it is in the private sibling repo `gcontext-framework` | not here |

The plans and the notes of the live server are private too, in the same sibling repo.
