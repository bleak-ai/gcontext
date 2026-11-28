# Limits of the advanced parts

The limits of a handbook on this machine are in [../limits.md](../limits.md).

- **Agents.** The only reader of agent transcripts is `claude-code`. Other agents can write session packages (the `package` reader), or send text to a server. Readers for Codex and pi are planned. See [agents.md](agents.md).
- **The model runner.** The default calls `claude -p` with your Claude Code login. It removes `ANTHROPIC_API_KEY` from the environment of the call, so an API key alone does not work there. `GCONTEXT_MODEL_PROVIDER` picks another runner ([configuration.md](configuration.md#environment)).
- **Who accepts.** A handbook with `"review": false`, or with the key `rules` and no `review`, accepts each capture by itself ([configuration.md](configuration.md#settingsjson)), and `gcontext undo <name>` takes the newest change back. Any other handbook waits for Accept. On a server, the switch Automatic capture on the card of an agent accepts the proposal of each ready session by itself. The server has no undo for it: the quality of the capture and the rules carry the safety. A long Claude Code conversation that never compacts, never ends, and stays under 100 new messages gets no automatic capture on a server until one of them happens.
- **The Preanalyse does not decide.** It describes a session. It does not read your rules or the handbook, so it does not say if a capture is worth it.
- **Reviews of old sessions.** The viewer does not list the proposal of a session from before `since`. `gcontext inbox --before-since` shows it.
- **One machine, or one server on your tailnet.** The state and the viewer are on one machine. `gcontext serve` and `gcontext connect` put them on a server, and any agent can register and send text to it ([conventions.md](conventions.md)). The viewer and the server have no sign-in: the tailnet is the gate. Only the public listener, for a chat app connector, has a login. See [server.md](server.md).
- **`remember`.** It makes no folder and no guide. It does not look for secrets.
- **Read status observes native Read only.** The optional Claude Code display does not track Bash, search results, automatic instruction imports, or child-agent reads. A project has one status command: a second handbook of the same project gets its start hook and its guard, not the status line. See [Read status](read-status.md).
- **A stuck review recovery needs a person.** A review Retry can move the lock of a dead worker. If the recovery worker itself stops while it holds the recovery claim (`<lock>.review-recovery`), Retry stops until a person inspects and moves that claim.

For projects using the earlier `gcontext init` setup, open Claude Code at the project root. A session started in a subfolder or a git worktree is not captured by that setup.
