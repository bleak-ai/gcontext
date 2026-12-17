# The local helper

With a local handbook, the helper is the process that takes finished sessions from the queue and captures them. It also answers the setup test and hosts the door, the address of the project screen on 127.0.0.1, ports 47800 to 47809. Code: `src/local/worker-start.ts` and `worker()` in `src/local/events.ts`.

- **It starts on demand.** No service of the system starts it. A session hook, the setup test, `gcontext on`, and `/gcontext` start it when it does not run. It gets the environment of the receipt (`~/.gcontext/.local/install.json`) only, never the one of the caller, so the variables of an agent session do not reach the captures.
- **One at a time.** The helper takes the lock `.local/locks/worker-main` and writes `.local/worker.json` with its process, its build and its program. A second start finds the lock busy and ends at once. A helper of another build or program is stopped and started again, so an upgrade runs the new code at the next session.
- **It stops when idle.** After 10 minutes with no wake and no door request, it ends when no capture waits (an entry that is not done, with fewer than 8 tries), no setup test waits for its answer, no session is open, and no setup session is still running. Only active projects count.
- **After a restart or a crash**, a capture that waits starts at the next hook or gcontext command, not at login. All state is on disk with locks, so a helper can stop at any time.
- **The upgrade from 0.3.0.** 0.3.0 ran the helper as a launchd job (`~/Library/LaunchAgents/ai.gcontext.capture.plist`). The first hook or setup after the upgrade stops that job, moves the plist to `.local/originals/` (never deletes it), and records the receipt as version 2. `gcontext uninstall` does the same for a receipt of 0.3.0.

Why on demand and no service, decided 14 Dec 2026: one code path on macOS, Linux and Windows instead of three service managers, three failure texts and three ways to uninstall. With launchd a running helper kept its old code until setup started the job again. The cost: a waiting capture waits for the next session instead of the login.

## On macOS, Linux and Windows

- **Command lines.** The hooks, the status line and the `/gcontext` commands come from `commandLine()` in `src/local/command-line.ts`. On macOS and Linux each word is in single quotes, with the absolute node, as before. On Windows the line is `node "C:/Users/x/.../gcontext.js" local-event claude SessionEnd`: Claude Code runs it in Git Bash, or in PowerShell when Git Bash is missing. Git Bash eats a backslash outside quotes, and PowerShell cannot start a quoted program path, so the line has node from PATH, forward slashes and double quotes. The cost: node is not pinned on Windows.
- **Agent programs.** On Windows `claude` and `codex` are often npm shims (`claude.cmd`). Node cannot start a `.cmd` file by itself, so `agentSpawn()` runs it through cmd.exe, each word in double quotes. The prompt goes on stdin, never in a word.
- **Processes.** Windows has no `ps`. `src/local/process-info.ts` trusts a live process number there, and stops a tree with `taskkill /T /F`.
- **Paths.** One project has one key: `canonical()` gives `path.resolve()` with an upper-case drive letter, since git prints `C:/a` and a hook gives `C:\a`. A file is inside a folder by `path.relative` (`inside()` in `src/local/registry.ts`), and a saved key uses `/` on every system.
- **Line endings.** `.gitattributes` keeps LF in a Windows checkout: the templates split on `{{command}}` and generated files are compared by their sha.
- **Not proven on Windows:** the Codex hooks, and the folder name that Claude Code gives the sessions of a Windows project (gcontext expects `C--Users-x-proj` for `C:\Users\x\proj`). The rest passed `npm run e2e:package` on a Windows runner once, with stand-in agents.
