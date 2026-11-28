# What the door tells the agent

`initialize` answers with instructions: the name of the handbook, its purpose (the line `Purpose:` of `rules.md`), and when to use the tools: the user says "the handbook", "gcontext", or the name, or a question fits the purpose. Reason: an agent with only the door, such as claude.ai, got the tool descriptions and nothing more, and often did not use the tools. The word for a person is "the handbook" in every agent. The name is only necessary when an agent has more than one handbook.

A client reads the instructions and the tool list at its next connect: a new session or `/mcp` in Claude Code, a reconnect in claude.ai. Not checked: if claude.ai gives the instructions to the model.

The texts that the agent reads are the `mcp-*.md` files of `src/gateway/server/`. They reach every handbook: [where a change goes](../../development/text-changes/index.md).
