# Proofs of agents and the server

Run the proof of each part that you changed. No proof makes a model call.

| You change | Run |
| --- | --- |
| The local hooks, the guard, the read status | `e2e:load` (nine proofs one after the other) |
| The server routes, `connect`, remove a handbook | `e2e:server` |
| Register and text send | `e2e:text` |
| The Agents tab, the Test of an agent | `e2e:connection` |
| Start a handbook, the rules routes | `e2e:start` |
| The plugin | `e2e:plugin`. `npm run plugin:hooks` writes its hooks again |
| The connector, OAuth, the public listener | `e2e:connector` |
| Chat app, copy and paste | `e2e:chat` |
| Direct changes, Change files, Undo | `e2e:edit` |
| The handbook copy | `e2e:copy` |

## The setup and the public local version

| You change | Run |
| --- | --- |
| The setup flow, its step messages, the guide (`src/cli/setup/`) | `e2e:setup`, then `e2e:setup-connect` (the helper started on demand, and the upgrade from the launchd job of 0.3.0), `e2e:setup-capture`, `e2e:setup-events`, `e2e:setup-memory` |
| The Claude Code commands of setup (`src/local/commands/`, `src/local/install.ts`) and `gcontext show` (`src/local/show.ts`) | `e2e:setup-connect` (setup, the file of the person, an install from before, `gcontext show` with a stand-in show-context), `e2e:public` (reset, restore, uninstall). The setup proofs run `dist/cli.js` when it is there: run `npm run build:package` first |
| The start list and its links to the viewer | `e2e:view`, `e2e:view-idle` |
| The README, `manual/`, and the commands they name | `e2e:public` |
| The npm package as a new user gets it, on macOS, Linux and Windows: the real hooks and status line in sh, Git Bash and PowerShell, the helper, its door, a capture, uninstall (`src/local/command-line.ts`, `src/local/process-info.ts`, `src/local/worker-start.ts`) | `e2e:package`, run by hand before a release. CI runs only the type check |
| The setup on a real machine with both signed-in agents | `check:setup-real-host -- --approved`. It makes up to six model calls. Its messages: `tests/e2e/setup-real-host.md` |
| The start text of a local handbook (`src/local/start.md`, `context-local.md`) | `e2e:public`: check 75 asserts the no-write rule and that the `gcontext remember` line is gone. Change it with the text |
