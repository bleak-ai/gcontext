# How the handbook copy is updated

The last hook of `SessionStart` and `Stop` updates the [handbook copy](use.md) `gcontext-handbook/` in the background.

- In a git repo, the lines `gcontext-handbook/` and `.gcontext-handbook.*` go in the exclude file of the repo (`git rev-parse --git-path info/exclude`, also in a worktree), so the repo does not see the copy. A project with no git gets no line.
- `.gcontext-handbook.old/` is the copy before the last update. An update writes `.gcontext-handbook.new/`, then swaps the folders, so the copy is always whole. A lock folder, `.gcontext-handbook.lock/`, stops two updates at the same time; a lock older than 10 minutes is stale.
- The hook removes no file. The folders of earlier updates move to `<TMPDIR>/gcontext-handbook-trash/`.
- When the server does not answer, the copy stays as it was.

The hook and its answers: [clients/claude-code/README.md](../../../../clients/claude-code/README.md#the-handbook-copy). Proof: `npm run e2e:copy`.
