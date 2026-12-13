# Checks of a change

`npm run check` is the type check of the root and the viewer. It must give 0 errors. After it, run the proof of each part that you changed.

A proof runs the real command in a temporary data folder, with stub or replay answers. No proof of this folder makes a model call. A proof writes an artifact to `tests/e2e/artifacts/`. Commit the artifact only when the proof or its expectations changed. Restore the others with `git restore`.

Do not run two proofs at the same time. Most of them open ports on 127.0.0.1, or use uv, the local embedding model, and the shared cache in `tests/e2e/runs/cache/`.

A passing E2E run removes its temporary folders. Set `GCONTEXT_E2E_KEEP=1` to keep them. A failure, SIGINT or SIGTERM keeps the folders and prints each path to stderr. A proof that reports a failed check and still exits with code 0 calls `markFailed()`. A benchmark run directly keeps its answers by default. When an E2E starts a benchmark, the parent owns its folders until the proof ends.

In this folder:

- [proofs/](proofs/index.md): which proof to run for which change. Read it first
- [failing.md](failing.md): known failures that are not your fault
- [model-calls.md](model-calls.md): which command makes a model call, so it needs a yes
- [write.md](write.md): the form of a new proof
