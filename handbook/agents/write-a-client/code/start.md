# The export start of server.ts

`server.ts` can also export `start(handbook, tools)`, for a client with `start` in its client file. The Start box of the Agents tab of a handbook of Start a handbook calls it (the action `handbook-start`). `handbook` has `name`, `server` (the address that the Agents tab uses in its commands), `reserved` (the IDs that a line of `rules.md` must not use), and `since` (when the handbook was made). It gives `{prompt, plugin}`: the prompt for the agent with every blank filled, and `true` when the client saw its agent ask from a folder that is not connected yet, since the handbook was made. The type is `ClientStart`.

A client can also return `kickoffHint` with the instruction for starting the first session in the connected folder. Start shows it after the rules and connection are ready, until a session or the first handbook content arrives.
