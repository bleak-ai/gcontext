# The local helper

With a local handbook, the helper is the process that takes finished sessions from the queue and captures them. It also answers the setup test and hosts the door, the address of the project screen on 127.0.0.1, ports 47800 to 47809. Code: `src/local/worker-start.ts` and `worker()` in `src/local/events.ts`.

- **It starts on demand.** No service of the system starts it. A session hook, the setup test, `gcontext on`, and `/gcontext` start it when it does not run. It gets the environment of the receipt (`~/.gcontext/.local/install.json`) only, never the one of the caller, so the variables of an agent session do not reach the captures.
- **One at a time.** The helper takes the lock `.local/locks/worker-main` and writes `.local/worker.json` with its process, its build and its program. A second start finds the lock busy and ends at once. A helper of another build or program is stopped and started again, so an upgrade runs the new code at the next session.
- **It stops when idle.** After 10 minutes with no wake and no door request, it ends when no capture waits (an entry that is not done, with fewer than 8 tries), no setup test waits for its answer, no session is open, and no setup session is still running. Only active projects count.
- **After a restart or a crash**, a capture that waits starts at the next hook or gcontext command, not at login. All state is on disk with locks, so a helper can stop at any time.
- **The upgrade from 0.3.0.** 0.3.0 ran the helper as a launchd job (`~/Library/LaunchAgents/ai.gcontext.capture.plist`). The first hook or setup after the upgrade stops that job, moves the plist to `.local/originals/` (never deletes it), and records the receipt as version 2. `gcontext uninstall` does the same for a receipt of 0.3.0.

Why on demand and no service, decided 14 Dec 2026: one code path on macOS, Linux and Windows instead of three service managers, three failure texts and three ways to uninstall. With launchd a running helper kept its old code until setup started the job again. The cost: a waiting capture waits for the next session instead of the login.
