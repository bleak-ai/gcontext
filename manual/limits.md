# Limits

- gcontext supports macOS, Linux and Windows. The proofs run on all three in CI. On Windows, the Codex hooks are not tested yet, and the folder where Claude Code keeps the sessions of a Windows project is not checked on a real machine.
- Each Git worktree or clone needs its own setup.
- Start sessions in the registered project root. A session started in a subfolder is not captured.
- An abrupt exit can leave a session pending. Run `gcontext doctor` to inspect it.
- Undo stops if a later edit changed the same file. It changes nothing when it refuses.
- A capture can write private facts into Git. Use Drop lines and review changes before you share them.
