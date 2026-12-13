# Test the connection of an agent

**Test the connection** is in the menu "⋯" of each card of the Agents tab. It tests the agent while you watch:

1. **The server side.** The server checks at once that the handbook folder reads, that the agent file reads, and that it can write the folder of the sends of the agent. A failed check says why.
2. **One line for each row**, Read and Write, with what to do. A line says "waiting", then "✓ came <time>" when the server sees its call after the start of the test. If the viewer cannot read the latest calls, it keeps confirmed calls on screen and retries. When the status is available, a line with no call after 1 minute shows what to check. Stop or Close ends the test.

A test send (`?test=1`) is checked and counted and writes nothing, so it never shows in Sessions. No model call.

## The times on a card

- The server keeps the calls of each agent in `~/.gcontext/<name>/seen/<agent>.json`: for the register, the start text, the read, and the send, the last time and the count. [contract/seen.md](../contract/seen.md) says which call is which kind.
- It writes the file of an agent at most once in 5 seconds, and when it stops; a crash can lose the counts of a few seconds. The tab also shows the counts that wait for the file.
- Before the first logged call, the times come from the files: the agent file for the register, and the newest record or text for the send.

## Remove agent

Remove agent, in the menu "⋯" of the card, deletes the agent file and its log. The sessions that it sent stay.

Proof of the Agents tab: `npm run e2e:connection`.
