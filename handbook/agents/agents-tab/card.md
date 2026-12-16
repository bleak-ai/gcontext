# The card of an agent on the Agents tab

Each agent of a handbook has one card. It has these parts:

- The top line: the icon of the kind, the name of the agent (its label, with its ID as a quiet second name when the two differ), and one sentence of where it works.
- Two rows, the same for every kind: "← Read" (how the agent gets the handbook) and "→ Write" (how it sends). Each row: one sentence of what happens, a grey line with the way it happens (hook, MCP tools, copy and paste, HTTP call), and on the right the last time that the server saw the call of the row, or "never".
- **You allow**: [the switches of the agent](switches.md).
- The quiet menu "⋯": How it was set up (the steps or the command of the client, and the Details with the addresses and the times of all the calls), Test the connection, Remove agent.

The card has the plain look of the viewer: a grey border, 8 px corners, no shadow, and the icon of the kind on a small square tile, its lines in the hue of the kind, dark enough for the white page (`oklch(0.52 0.12 <hue>)`).

A card has no status word. The maintainer rejected "working", "not used yet", "quiet": "How do we know that they are updated?" The server sees only calls and their times, so the card shows only those. He also rejected too much information ("make it more minimal ... read action -> write action -> Simple") and rows that do not say the mechanism ("is it through mcp, api?").

The texts come from the client file: [write-a-client/card.md](../write-a-client/client-file/card.md). An agent file that does not read is one plain line, and the other cards show.
