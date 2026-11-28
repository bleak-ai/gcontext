# Automatic capture

Automatic capture is the switch **Capture and accept by itself** on the card of an agent, on the Agents tab, off by default. When it is on, the client says when a session is ready, with a "ready" mark on a send that it already makes. The server then captures the new messages and **accepts the proposal by itself**, one capture at a time for the whole server. There is no undo for an automatic Accept: the quality of the capture and the rules carry the safety. See [review/accept.md](../review/accept.md#automatic-accept).

- The client decides when a session is ready, and why. The core has no timer and does not ask why. The Claude Code client sends the mark when the conversation ends (also after `/clear`), at compaction, and after 100 new messages. Each tool call and each tool result counts as one message.
- A lost end mark is sent again with the next send of the same agent.
- With the switch off, the server keeps no mark, so a later switch on does not capture old sends.
- The row says "automatic" and why, for example "part 2: automatic, the conversation ended".
- A refused automatic capture (no first fact index, a lock) shows its message on the row, and the next mark tries again.
- A client that sends no mark shows no switch. A session package has no agent, so it has no switch.
- A long conversation that never compacts, never ends, and stays under 100 new messages gets no capture until one of them happens.

Why: "it's too much effort that every time I do something in a handbook, I have to then go into G context and do the capture". The manual way stays for people who want it, and automatic is for people who do not want to manage the context. Marks and clients: [agents/contract/send/ready-mark.md](../../agents/contract/send/ready-mark.md). Code: `src/gateway/ready/`, `viewer/server/automatic.ts`.
