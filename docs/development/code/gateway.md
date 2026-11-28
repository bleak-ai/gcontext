# The parts of src/gateway

`src/gateway/` is everything between a session and the handbook.

| Folder or file | Its part |
| --- | --- |
| `capture-flow.ts` | One capture and one Accept, for the command and the viewer. The entry for all modes |
| `extraction/`, `proposal/` | The two-call capture: pieces, then changes. `proposal/` also applies and marks every proposal |
| `steps/` | Select, Compare, Place, Write with Jev, and the filter. `mode.ts` picks the mode |
| `shortlist/` | The shortlist capture. It uses Compare, Place, and Write of `steps/` |
| `facts/` | The fact index: `lines.ts` (by code), `build.ts`, `embed.py` (the local model, with uv) |
| `preanalyse/` | The Preanalyse |
| `review/`, `review-contract.ts` | Ask why, rule change, rerun, recovery |
| `ready/` | The ready marks of automatic capture |
| `edit/` | Direct changes and their Undo |
| `agents/` | The agents of a handbook, their clients, and their switches |
| `load/` | The read status and the load contract |
| `server/` | The HTTP routes, the MCP door, OAuth, packages, remove a handbook |
| `state/` | Paths, settings, rules, the lock, the handbook files |
| `contracts/` | The data forms that parts share |
| `otlp.ts`, `phoenix.ts`, `timings.ts` | Traces and times of a capture |
| `relocate.ts` | After a handbook or a project moved: move the Preanalyses, the discard marks, and the source edits to the new session paths |

A folder with an `index.md` (`agents/`, `load/`, `server/`, the Claude Code `load/`) says more.
