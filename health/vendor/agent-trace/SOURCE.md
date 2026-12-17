# agent-trace, vendored

A pinned copy of the build (`dist/`) of agent-trace, so the package needs no install from a private path.

- Source: the agent-trace repo of the maintainer, commit `7008a29`, built on 7 Dec 2026. That checkout had changes that were not committed yet; this build includes them, and the proofs of gcontext pass with it.
- Only the `.js` files and `LICENSE` are kept. The code imports only Node built-ins.
- `index.js` is the API (`runAgent`, `AgentError`, `runMeta`, `configure`, `fileStore`, `withRun`, `traceHandler`). `viewer.js` is the trace viewer page.
- To update: build agent-trace, copy its `dist/` here, and note the new commit.
