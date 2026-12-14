# Limits

- gcontext supports macOS and Linux. The proofs run on both in CI.
- Each Git worktree or clone needs its own setup.
- Start sessions in the registered project root. A session started in a subfolder is not captured.
- An abrupt exit can leave a session pending. Run `gcontext doctor` to inspect it.
- Undo stops if a later edit changed the same file. It changes nothing when it refuses.
- A capture can write private facts into Git. Use Drop lines and review changes before you share them.
