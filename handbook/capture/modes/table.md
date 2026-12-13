# The capture modes in one table

| Mode | What it does | Model calls | Needs | State | Code | Proof |
| --- | --- | --- | --- | --- | --- | --- |
| `two-calls` | Claude takes pieces out of the full session. Claude then writes the change of each group of pieces. | Claude: 1 extraction (more for a long session, 1 correction of an answer that is not valid), then 1 or more for each group | Claude login | **Default** since 2026-11-18. The fallback of the other modes when Jev has no key | `src/gateway/extraction/`, `src/gateway/proposal/` | `e2e:repair`, `e2e:automatic`, `npm run e2e -- --stub` |
| `shortlist` | Code scores the passages against the folders. Jev keeps the lasting ones and chooses the folder of each. Claude writes once for each group of each folder. | Jev, then 1 Claude Write for each group of each folder. None when nothing is kept | Jev key, fact index. `## Folders` in `rules.md` for more than one folder | **Live on the handbooks of the maintainer**. Set it by name | `src/gateway/shortlist/`, then `src/gateway/steps/` | `e2e:shortlist-capture` |
| `steps` | Jev selects each passage, compares it with the handbook, and places it. Claude writes. | Jev, then 1 Claude Write for each group | Jev key | **Built, not used.** It was the default from 2026-11-17 to 2026-11-18. Its Compare, Place, and Write are the second half of shortlist | `src/gateway/steps/` | `e2e:steps-capture` |
| `filter` | Jev removes the blocks of the session that a later session does not need. Then the two-call capture runs on the rest. | Jev, then the calls of `two-calls` | Jev key | **Built, not used** | `src/gateway/steps/filter.ts` | `e2e:filter-capture` |
| Public local version | The plan for new users: `two-calls` with `claude -p` on the user's own login, on the machine of the user, started by the hooks of Claude Code. The Jev key is optional, never required. | As `two-calls` | Claude login, Node 22, uv | **Decided, not built.** Not a new value of `capture` | None yet | None |
| Capture by the session itself | The agent of the session captures through MCP tools of gcontext. | No extra call of gcontext | An agent with the tools | **An idea for later** | None | None |

A request of the owner (Ask the handbook) always takes its own short path in `two-calls`: no extraction, one Claude call. See [ask-the-handbook.md](../ask-the-handbook.md).
