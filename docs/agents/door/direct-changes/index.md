# Direct changes

An agent can change the handbook files directly, for example to move many files and folders in one talk with the owner. The owner turns on the switch **Change files directly** on the card of the agent, under "You allow". It is off by default. Only an agent that reaches the door has the switch: a chat app with copy and paste has none. The Change dialog of the Handbook tab has the link **Edit with an agent**: it lists these agents, each with its switch. With one switch on, it shows the edit prompt to paste into that agent. The prompt asks the agent to say each change first and to make it after the yes of the owner.

Why not through a capture: a proposal changes lines, and it has no move. A restructure through it would make the model type each moved file again.

In this folder:

- [tools.md](tools.md): `write`, `edit`, `move`, `remove`, and what they refuse.
- [undo.md](undo.md): the record of each change, the Changes list, Undo, and the fact index.

Rejected: an edit mode with a snapshot, an End, and an Accept that waits. The maintainer forgot that it was off at his first real try.

Known fault: the start text of Claude Code says "The tools only read. You cannot change the handbook", also for an agent with Change files directly on (`clients/claude-code/prompts/index-at-start.md`).

Code: `src/gateway/server/mcp.ts`, `src/gateway/edit/`. Proofs: `npm run e2e:server`, `npm run e2e:edit`.
