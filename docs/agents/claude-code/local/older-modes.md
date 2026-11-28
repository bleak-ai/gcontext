# The older load modes: tree, status, focus

`gcontext load <name> --mode tree|status|focus` still works. `focus` is the base of `--on`. Use `--on` for a new setup. An existing `--mode focus` setup needs no state migration. The hooks do not need `gcontext` on PATH or `GCONTEXT_DATA_DIR`. The CLI commands need the same data folder to find the handbook.

| Mode | What it does | State |
| --- | --- | --- |
| `focus` | The [read display](display.md) | current, as `--on` |
| `status` | A status line with the handbook tree (at most 12 rows) and the state of each file: `sent`, `read`, `partial`, `earlier`, `unread`, `unknown` | old, from the load trial |
| `tree` | The same tree as a hook message at the start, after a read, and at a compaction (at most 80 files and 160 rows), with `full`, `partial`, `earlier`, `unread` | old, from the load trial |

The labels are records of what was sent and read. They do not prove that Claude used a file.

Code: `src/readers/claude-code/load/`, `src/gateway/load/`, `src/cli/load.ts`. Proof: `npm run e2e:load`. No live model or browser check ran in these proofs.
