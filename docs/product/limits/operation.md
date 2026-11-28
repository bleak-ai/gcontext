# Limits of where it runs

- **One machine, or one server on your network.** The state and the viewer are on one machine. `gcontext serve` puts them on a server. The viewer and the server have no sign-in: your private network is the gate. Only the public listener, for a chat app connector, has a login. See [run a server](../../server/setup/index.md).
- **The load is plain.** The agent gets the root `index.md` at the start and opens the other files itself. On this machine there is no search command for the handbook. The MCP door of a server has a search.
- **The guard asks, and it does not see Bash.** A shell command can still write into the handbook. See [Claude Code](../../agents/claude-code/index.md).
- **The read status sees native Read only.** See [read status](../../agents/claude-code/local/index.md).
- **A stuck review recovery needs a person.** A review Retry can move the lock of a dead worker. If the recovery worker itself stops while it holds the recovery claim (`<lock>.review-recovery`), Retry stops until a person inspects and moves that claim.
